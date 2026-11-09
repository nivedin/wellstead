import { createRemoteJWKSet, jwtVerify } from 'jose';

import { PUSH_LIMIT, type SignInResponse, type SyncRequest, type SyncRow } from '../../src/lib/sync-protocol';

export { UserData } from './user-data';

type Account = { id: string; email: string; name: string; given_name: string; photo: string | null };

/**
 * The app's API:
 * - POST /auth/google with Google's ID token: signs in, making the account the first time.
 * - POST /sync: swaps changes with the phone (see `sync` in store.ts).
 * - DELETE /data: empties the account, for a phone whose data replaces it.
 * - POST /auth/sign-out: ends this phone's session.
 * - DELETE /account: removes the account and everything in it.
 * Everything but signing in needs `Authorization: Bearer <token>`.
 */
export default {
  async fetch(request, env): Promise<Response> {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    try {
      if (route === 'POST /auth/google') return await signIn(request, env);

      const session = await authenticate(request, env);
      if (!session) return error(401, 'Not signed in');
      const data = env.USER_DATA.getByName(session.account.id);

      switch (route) {
        case 'POST /sync': {
          const body = parseSync(await request.json());
          if (!body) return error(400, 'Malformed sync');
          return Response.json(await data.sync(body));
        }
        case 'DELETE /data':
          await data.clear();
          return new Response(null, { status: 204 });
        case 'POST /auth/sign-out':
          await env.DB.prepare('DELETE FROM session WHERE token_hash = ?').bind(session.tokenHash).run();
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
      console.error(route, e);
      return error(500, 'Something went wrong');
    }
  },
} satisfies ExportedHandler<Env>;

const error = (status: number, message: string) => Response.json({ error: message }, { status });

// Kept between requests, so Google's keys are fetched once per isolate, not per sign-in.
let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

async function signIn(request: Request, env: Env): Promise<Response> {
  const body = await request.json<{ idToken?: unknown }>().catch(() => null);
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
  await env.DB.prepare('INSERT INTO session (token_hash, account_id, created_at, used_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), account.id, now, now)
    .run();

  const response: SignInResponse = {
    token,
    profile: { email: account.email, name: account.name, given_name: account.given_name, photo: account.photo },
    data: await env.USER_DATA.getByName(account.id).summary(),
  };
  return Response.json(response);
}

async function authenticate(request: Request, env: Env) {
  const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const tokenHash = await sha256(token);
  const account = await env.DB.prepare(
    `SELECT account.id, account.email, account.name, account.given_name, account.photo
     FROM session JOIN account ON account.id = session.account_id WHERE session.token_hash = ?`,
  )
    .bind(tokenHash)
    .first<Account>();
  return account ? { account, tokenHash } : null;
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
  const { cursor, changes } = body as Record<string, unknown>;
  if (typeof cursor !== 'number' || !Number.isSafeInteger(cursor) || cursor < 0) return null;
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
  return changes.every(isRow) ? { cursor, changes } : null;
}
