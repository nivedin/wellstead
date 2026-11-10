import { createRemoteJWKSet, jwtVerify } from 'jose';

import { PUSH_LIMIT, type SignInResponse, type SyncRequest, type SyncRow } from '../../src/lib/sync-protocol';

export { UserData } from './user-data';

type Account = { id: string; email: string; name: string; given_name: string; photo: string | null };

/**
 * The app's API:
 * - POST /auth/google with Google's ID token: signs in, making the account the first time.
 * - POST /sync: swaps changes with the phone (see `sync` in store.ts).
 * - DELETE /data: empties the account, for a phone whose data replaces it, and answers with the new epoch.
 * - POST /auth/sign-out: ends this phone's session.
 * - POST /auth/sign-out/all: ends the account's session on every phone.
 * - DELETE /account: removes the account and everything in it.
 * Everything but signing in needs `Authorization: Bearer <token>`.
 */
const DAY = 24 * 60 * 60 * 1000;
/** A phone unopened this long signs in again. */
const SESSION_IDLE = 90 * DAY;
/** Phones signed in to one account at a time; the longest unused go first. */
const SESSION_LIMIT = 20;
/** A sign-in is one token; a sync is 500 rows at most, a few hundred bytes each. */
const SIGN_IN_BYTES = 16 * 1024;
const SYNC_BYTES = 4 * 1024 * 1024;

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    try {
      if (route === 'POST /auth/google') {
        // Nothing but the address says who this is yet.
        const from = request.headers.get('CF-Connecting-IP') ?? 'unknown';
        if (!(await env.SIGN_IN_LIMIT.limit({ key: from })).success) return error(429, 'Too many requests');
        return await signIn(request, env);
      }

      const session = await authenticate(request, env, ctx);
      if (!session) return error(401, 'Not signed in');
      if (!(await env.ACCOUNT_LIMIT.limit({ key: session.account.id })).success) return error(429, 'Too many requests');
      const data = env.USER_DATA.getByName(session.account.id);

      switch (route) {
        case 'POST /sync': {
          const body = parseSync(await readJson(request, SYNC_BYTES));
          if (!body) return error(400, 'Malformed sync');
          const answer = await data.sync(body);
          return answer ? Response.json(answer) : error(507, 'Account is full');
        }
        case 'DELETE /data':
          return Response.json({ epoch: await data.clear() });
        case 'POST /auth/sign-out':
          await env.DB.prepare('DELETE FROM session WHERE token_hash = ?').bind(session.tokenHash).run();
          return new Response(null, { status: 204 });
        case 'POST /auth/sign-out/all':
          await env.DB.prepare('DELETE FROM session WHERE account_id = ?').bind(session.account.id).run();
          return new Response(null, { status: 204 });
        case 'DELETE /account':
          await data.destroy();
          await env.DB.batch([
            env.DB.prepare('DELETE FROM session WHERE account_id = ?').bind(session.account.id),
            env.DB.prepare('DELETE FROM account WHERE id = ?').bind(session.account.id),
          ]);
          return new Response(null, { status: 204 });
        default:
          return error(404, 'Not found');
      }
    } catch (e) {
      if (e instanceof TooLarge) return error(413, 'Too large');
      console.error(route, e);
      return error(500, 'Something went wrong');
    }
  },
} satisfies ExportedHandler<Env>;

class TooLarge extends Error {}

/** The body as JSON, or null when it isn't. Stops reading at `limit` bytes, whatever the header says. */
async function readJson(request: Request, limit: number): Promise<unknown> {
  if (Number(request.headers.get('Content-Length') ?? 0) > limit) throw new TooLarge();
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new TooLarge();
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(await new Blob(chunks).text());
  } catch {
    return null;
  }
}

const error = (status: number, message: string) => Response.json({ error: message }, { status });

// Kept between requests, so Google's keys are fetched once per isolate, not per sign-in.
let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

async function signIn(request: Request, env: Env): Promise<Response> {
  const body = (await readJson(request, SIGN_IN_BYTES)) as { idToken?: unknown } | null;
  if (typeof body?.idToken !== 'string') return error(400, 'Missing idToken');
  // An empty audience would skip the audience check and admit tokens meant for any app.
  if (!env.GOOGLE_CLIENT_ID) throw new Error('GOOGLE_CLIENT_ID is not set');

  jwks ??= createRemoteJWKSet(new URL(env.GOOGLE_JWKS_URL));
  let claims;
  try {
    ({ payload: claims } = await jwtVerify(body.idToken, jwks, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: env.GOOGLE_CLIENT_ID,
    }));
  } catch {
    return error(401, 'Invalid Google sign-in');
  }
  const sub = claims.sub;
  if (!sub) return error(401, 'Invalid Google sign-in');
  const text = (key: string) => (typeof claims[key] === 'string' ? (claims[key] as string) : '');

  const now = Date.now();
  // Google's name and photo can change; the account follows them.
  const account = await env.DB.prepare(
    `INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (google_sub) DO UPDATE SET
       email = excluded.email, name = excluded.name, given_name = excluded.given_name,
       photo = excluded.photo, updated_at = excluded.updated_at
     RETURNING id, email, name, given_name, photo`,
  )
    .bind(crypto.randomUUID(), sub, text('email'), text('name'), text('given_name'), text('picture') || null, now, now)
    .first<Account>();
  if (!account) throw new Error('Account upsert returned nothing');

  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO session (token_hash, account_id, created_at, used_at) VALUES (?, ?, ?, ?)').bind(
      await sha256(token),
      account.id,
      now,
      now,
    ),
    // Sign-ins left unfinished and phones long gone would otherwise stay for good.
    env.DB.prepare(
      `DELETE FROM session WHERE account_id = ?1 AND (used_at < ?2 OR token_hash NOT IN (
         SELECT token_hash FROM session WHERE account_id = ?1 ORDER BY used_at DESC LIMIT ?3))`,
    ).bind(account.id, now - SESSION_IDLE, SESSION_LIMIT),
  ]);

  const response: SignInResponse = {
    token,
    profile: { email: account.email, name: account.name, given_name: account.given_name, photo: account.photo },
    data: await env.USER_DATA.getByName(account.id).summary(),
  };
  return Response.json(response);
}

async function authenticate(request: Request, env: Env, ctx: ExecutionContext) {
  const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const tokenHash = await sha256(token);
  const found = await env.DB.prepare(
    `SELECT account.id, account.email, account.name, account.given_name, account.photo, session.used_at
     FROM session JOIN account ON account.id = session.account_id WHERE session.token_hash = ?`,
  )
    .bind(tokenHash)
    .first<Account & { used_at: number }>();
  if (!found) return null;

  const { used_at, ...account } = found;
  const now = Date.now();
  if (now - used_at > SESSION_IDLE) {
    await env.DB.prepare('DELETE FROM session WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  // Once a day is enough to know a phone is still in use.
  if (now - used_at > DAY) {
    ctx.waitUntil(env.DB.prepare('UPDATE session SET used_at = ? WHERE token_hash = ?').bind(now, tokenHash).run());
  }
  return { account, tokenHash };
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The request if it's well formed, else null. Rows are otherwise stored as they come. */
function parseSync(body: unknown): SyncRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { cursor, changes, epoch } = body as Record<string, unknown>;
  if (typeof cursor !== 'number' || !Number.isSafeInteger(cursor) || cursor < 0) return null;
  if (epoch != null && (typeof epoch !== 'number' || !Number.isSafeInteger(epoch))) return null;
  if (!Array.isArray(changes) || changes.length > PUSH_LIMIT) return null;
  const isRow = (r: unknown): r is SyncRow => {
    if (typeof r !== 'object' || r === null) return false;
    const { tbl, id, updated_at, data } = r as Record<string, unknown>;
    return (
      typeof tbl === 'string' &&
      /^[a-z_]{1,40}$/.test(tbl) &&
      typeof id === 'string' &&
      id.length > 0 &&
      id.length <= 100 &&
      typeof updated_at === 'number' &&
      Number.isFinite(updated_at) &&
      typeof data === 'object' &&
      data !== null &&
      !Array.isArray(data)
    );
  };
  return changes.every(isRow) ? { cursor, changes, epoch: epoch ?? null } : null;
}
