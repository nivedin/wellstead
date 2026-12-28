import type { AccountResponse, Identity, Profile, Provider } from '../../src/lib/sync-protocol';

import type { Proven } from './proof';

/**
 * Accounts, the identities that sign in to them, and the nonces Apple sign-ins have used, in D1.
 *
 * `account.google_sub` is kept for the Worker from before (0002_identities.sql): the account's Google
 * subject, or `'none:' || id` while it has none. Every change to it rides in the batch that decides it,
 * guarded so a refused change never touches it.
 */

export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}

/** As D1: a batch is pre-bound statements run in one transaction, all or nothing, nothing in between. */
export interface Db {
  prepare(query: string): Statement;
  batch(statements: Statement[]): Promise<{ meta: { changes: number } }[]>;
}

/**
 * An account's synced rows, as its Durable Object holds them. Closed storage refuses syncs, so nothing
 * lands in it between deciding an account can go and its going.
 */
export interface Store {
  /** Closes the storage unless it holds something a person would miss; whether it did. */
  closeIfEmpty(accountId: string): Promise<boolean>;
  reopen(accountId: string): Promise<void>;
  /** Empties it for good: it stays closed. */
  destroy(accountId: string): Promise<void>;
}

export type LinkResult = { ok: true } | { ok: false; code: 'in_use' | 'has_provider' };
export type UnlinkResult =
  | { ok: true; refreshToken: string | null }
  | { ok: false; code: 'last' | 'not_linked' | 'not_allowed' };

const DAY = 24 * 60 * 60 * 1000;

/**
 * `query` with `values` bound to `?1`, `?2`…: as many as the highest number it uses, as D1 wants the
 * count to match.
 */
function sql(db: Db, query: string, values: unknown[]): Statement {
  const used = Math.max(0, ...[...query.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])));
  return db.prepare(query).bind(...values.slice(0, used));
}

/** Another request got there first: a key one statement relies on was taken meanwhile. */
function isUnique(e: unknown): boolean {
  const text = (x: unknown): string => (x instanceof Error ? `${x.message} ${text(x.cause)}` : '');
  return /UNIQUE constraint failed/.test(text(e));
}

async function ownerOf(db: Db, provider: Provider, subject: string): Promise<string | null> {
  const lookUp = () =>
    db
      .prepare('SELECT account_id FROM identity WHERE provider = ? AND subject = ?')
      .bind(provider, subject)
      .first<{ account_id: string }>();
  const row = await lookUp();
  if (row || provider !== 'google') return row?.account_id ?? null;
  // An account the Worker from before made without an identity row is this person's, as it always was.
  const { meta } = await db
    .prepare(
      `INSERT OR IGNORE INTO identity (provider, subject, account_id, email, created_at)
       SELECT 'google', google_sub, id, email, created_at FROM account WHERE google_sub = ?`,
    )
    .bind(subject)
    .run();
  return meta.changes > 0 ? ((await lookUp())?.account_id ?? null) : null;
}

/**
 * The parameters every statement below numbers from, so one guard reads the same in each:
 * ?1 the account, ?2 the account an identity moves from, ?3 provider, ?4 subject, ?5 now,
 * ?6 email, ?7 name, ?8 given name, ?9 photo.
 */
const params = (accountId: string, from: string | null, p: Proven, now: number) => [
  accountId,
  from,
  p.provider,
  p.subject,
  now,
  p.email,
  p.name,
  p.givenName,
  p.photo,
];

/** "The identity is on ?1 now": every statement after the one that decides carries it. */
const AT_A = 'EXISTS (SELECT 1 FROM identity WHERE provider = ?3 AND subject = ?4 AND account_id = ?1)';

/**
 * Google is the authority on the profile and overwrites it, as it always has. Apple only fills what's
 * empty: it gives the name once, and may give no email or a relay address.
 */
function profileRule(db: Db, values: unknown[], provider: Provider): Statement {
  return provider === 'google'
    ? sql(db, `UPDATE account SET email = ?6, name = ?7, given_name = ?8, photo = ?9, updated_at = ?5 WHERE id = ?1 AND ${AT_A}`, values)
    : sql(
        db,
        `UPDATE account SET
           email = CASE WHEN email = '' THEN ?6 ELSE email END,
           name = CASE WHEN name = '' THEN ?7 ELSE name END,
           given_name = CASE WHEN given_name = '' THEN ?8 ELSE given_name END,
           updated_at = ?5
         WHERE id = ?1 AND ${AT_A}`,
        values,
      );
}

/** An identity's email follows the provider, unless a later token leaves it out. */
const refreshEmail = (db: Db, values: unknown[]) =>
  sql(db, `UPDATE identity SET email = ?6 WHERE provider = ?3 AND subject = ?4 AND ?6 <> ''`, values);

/** The account `proven` signs in to, made the first time. Never matched by email. */
export async function signInWith(db: Db, proven: Proven, now: number): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const found = await ownerOf(db, proven.provider, proven.subject);
    if (found) {
      const values = params(found, null, proven, now);
      await db.batch([profileRule(db, values, proven.provider), refreshEmail(db, values)]);
      return found;
    }

    const id = crypto.randomUUID();
    const values = params(id, null, proven, now);
    try {
      await db.batch([
        // The placeholder keeps the Worker from before's trigger from firing, so a race shows as a
        // taken identity below rather than as a second identity row.
        sql(
          db,
          `INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
           VALUES (?1, 'none:' || ?1, ?6, ?7, ?8, ?9, ?5, ?5)`,
          values,
        ),
        sql(db, 'INSERT INTO identity (provider, subject, account_id, email, created_at) VALUES (?3, ?4, ?1, ?6, ?5)', values),
        ...(proven.provider === 'google' ? [sql(db, 'UPDATE account SET google_sub = ?4 WHERE id = ?1', values)] : []),
      ]);
      return id;
    } catch (e) {
      // Another request made this identity's account meanwhile: sign in to that one.
      if (attempt > 0 || !isUnique(e)) throw e;
    }
  }
}

/**
 * Adds `proven` to account `accountId`. One that's already another account's moves here when that
 * account holds nothing a person would miss; that account goes when nothing else signs in to it.
 */
export async function link(db: Db, store: Store, accountId: string, proven: Proven, now: number): Promise<LinkResult> {
  const { provider, subject } = proven;
  for (let attempt = 0; attempt < 2; attempt++) {
    const owner = await ownerOf(db, provider, subject);
    const values = params(accountId, owner, proven, now);

    if (owner === accountId) {
      await db.batch([profileRule(db, values, provider), refreshEmail(db, values)]);
      return { ok: true };
    }
    const mine = await db
      .prepare('SELECT subject FROM identity WHERE account_id = ? AND provider = ?')
      .bind(accountId, provider)
      .first();
    if (mine) return { ok: false, code: 'has_provider' };

    if (owner === null) {
      try {
        await db.batch([
          sql(db, 'INSERT INTO identity (provider, subject, account_id, email, created_at) VALUES (?3, ?4, ?1, ?6, ?5)', values),
          ...(provider === 'google'
            ? [sql(db, `UPDATE account SET google_sub = ?4, updated_at = ?5 WHERE id = ?1 AND ${AT_A}`, values)]
            : []),
          profileRule(db, values, provider),
        ]);
        return { ok: true };
      } catch (e) {
        // Taken meanwhile, by another account or by another of this provider here: look again.
        if (!isUnique(e)) throw e;
        continue;
      }
    }

    // Closed, its storage takes no sync until it goes or this gives up, so nothing lands in it meanwhile.
    if (!(await store.closeIfEmpty(owner))) return { ok: false, code: 'in_use' };

    let results;
    try {
      results = await db.batch([
        // 0 decides: moves only from the account it was on when looked at. Added now, as far as
        // removing goes (see `unlink`).
        sql(db, 'UPDATE identity SET account_id = ?1, created_at = ?5 WHERE provider = ?3 AND subject = ?4 AND account_id = ?2', values),
        // 1 Google: that account's mirror back to its placeholder, before 2, as google_sub is unique.
        sql(db, `UPDATE account SET google_sub = 'none:' || id, updated_at = ?5 WHERE id = ?2 AND ?3 = 'google' AND google_sub = ?4 AND ${AT_A}`, values),
        // 2 Google: this account's mirror.
        sql(db, `UPDATE account SET google_sub = ?4, updated_at = ?5 WHERE id = ?1 AND ?3 = 'google' AND ${AT_A}`, values),
        // 3
        profileRule(db, values, provider),
        // 4 Apple: the name Apple gave once, to the other account, fills blanks here.
        sql(
          db,
          `UPDATE account SET
             name = CASE WHEN name = '' THEN (SELECT name FROM account WHERE id = ?2) ELSE name END,
             given_name = CASE WHEN given_name = '' THEN (SELECT given_name FROM account WHERE id = ?2) ELSE given_name END,
             updated_at = ?5
           WHERE id = ?1 AND ?3 = 'apple' AND ${AT_A}`,
          values,
        ),
        // 5, 6 what the other account pays for comes too, when nothing signs in to it any more. RevenueCat has it as that
        // account's: it's told again, for this one, and lets that customer go.
        sql(
          db,
          `INSERT OR IGNORE INTO revenuecat_forget (customer, since)
           SELECT store_token, ?5 FROM account WHERE id = ?2 AND store_token IS NOT NULL
             AND EXISTS (SELECT 1 FROM subscription WHERE account_id = ?2 AND revenuecat_at IS NOT NULL)
             AND NOT EXISTS (SELECT 1 FROM identity WHERE account_id = ?2) AND ${AT_A}`,
          values,
        ),
        sql(db, `UPDATE subscription SET account_id = ?1, revenuecat_at = NULL WHERE account_id = ?2 AND NOT EXISTS (SELECT 1 FROM identity WHERE account_id = ?2) AND ${AT_A}`, values),
        // 7, 8 and that account goes.
        sql(db, `DELETE FROM session WHERE account_id = ?2 AND NOT EXISTS (SELECT 1 FROM identity WHERE account_id = ?2) AND ${AT_A}`, values),
        sql(db, `DELETE FROM account WHERE id = ?2 AND NOT EXISTS (SELECT 1 FROM identity WHERE account_id = ?2) AND ${AT_A}`, values),
        // 9
        sql(db, `UPDATE identity SET email = ?6 WHERE provider = ?3 AND subject = ?4 AND ?6 <> '' AND ${AT_A}`, values),
      ]);
    } catch (e) {
      await reopenIfKept(db, store, owner);
      // This account gained one of this provider meanwhile.
      if (!isUnique(e)) throw e;
      continue;
    }
    // More than one where its AI requests and the like went with it: D1 counts those too.
    if (results[8].meta.changes > 0) {
      // Only now the account is gone, its storage: no account or session names it any more.
      try {
        await store.destroy(owner);
      } catch (e) {
        console.error(`Storage left for deleted account ${owner}`, e);
      }
    } else {
      await reopenIfKept(db, store, owner);
    }
    // It moved meanwhile, and nothing else changed: look again.
    if (results[0].meta.changes === 0) continue;
    return { ok: true };
  }
  throw new Error('Linking kept changing under it');
}

/** Opens storage closed for a move that didn't take its account away. One that's gone stays closed. */
async function reopenIfKept(db: Db, store: Store, accountId: string): Promise<void> {
  try {
    const kept = await db.prepare('SELECT 1 FROM account WHERE id = ?').bind(accountId).first();
    if (kept) await store.reopen(accountId);
  } catch (e) {
    console.error(`Storage left closed for account ${accountId}`, e);
  }
}

/**
 * Takes `provider` off the account while another identity remains, for someone who has just proved
 * `prover`: the identity going, or one added to the account before it. So a way in added later, as by
 * a stolen session, can never take away the one the account had first, and that one can always take it
 * away. Sessions stay: Sign Out Everywhere is the way to end them. Returns Apple's refresh token, to
 * withdraw.
 */
export async function unlink(
  db: Db,
  accountId: string,
  provider: Provider,
  prover: Pick<Proven, 'provider' | 'subject'>,
  now: number,
): Promise<UnlinkResult> {
  const found = await db
    .prepare('SELECT subject, email, refresh_token FROM identity WHERE account_id = ? AND provider = ?')
    .bind(accountId, provider)
    .first<{ subject: string; email: string; refresh_token: string | null }>();
  if (!found) return { ok: false, code: 'not_linked' };

  const values = [accountId, provider, now, found.email, prover.provider, prover.subject];
  const gone = 'NOT EXISTS (SELECT 1 FROM identity WHERE account_id = ?1 AND provider = ?2)';
  const [removed] = await db.batch([
    // 0 decides
    sql(
      db,
      `DELETE FROM identity WHERE account_id = ?1 AND provider = ?2
         AND (SELECT COUNT(*) FROM identity WHERE account_id = ?1) > 1
         AND EXISTS (SELECT 1 FROM identity AS p WHERE p.account_id = ?1 AND p.provider = ?5 AND p.subject = ?6
           AND (p.provider = ?2 OR p.created_at < identity.created_at))`,
      values,
    ),
    // 1 Google: the mirror, and the photo that came from it.
    sql(db, `UPDATE account SET google_sub = 'none:' || id, photo = NULL, updated_at = ?3 WHERE id = ?1 AND ?2 = 'google' AND ${gone}`, values),
    // 2 The profile's email, if it was the removed one's.
    sql(
      db,
      `UPDATE account SET
         email = COALESCE((SELECT email FROM identity WHERE account_id = ?1 AND email <> '' ORDER BY created_at LIMIT 1), email),
         updated_at = ?3
       WHERE id = ?1 AND email = ?4 AND ${gone}`,
      values,
    ),
  ]);
  if (removed.meta.changes > 0) return { ok: true, refreshToken: found.refresh_token };

  // Why not, as it stands now.
  const left = await db
    .prepare('SELECT COUNT(*) AS n FROM identity WHERE account_id = ?')
    .bind(accountId)
    .first<{ n: number }>();
  if ((left?.n ?? 0) <= 1) return { ok: false, code: (left?.n ?? 0) === 0 ? 'not_linked' : 'last' };
  return { ok: false, code: 'not_allowed' };
}

/** The account as Settings shows it; null once it's gone. */
export async function accountView(db: Db, accountId: string): Promise<AccountResponse | null> {
  const [account, identities] = await Promise.all([
    db.prepare('SELECT email, name, given_name, photo FROM account WHERE id = ?').bind(accountId).first<Profile>(),
    db
      .prepare('SELECT provider, email FROM identity WHERE account_id = ? ORDER BY created_at, provider')
      .bind(accountId)
      .all<Identity>(),
  ]);
  if (!account) return null;
  return {
    profile: { email: account.email, name: account.name, given_name: account.given_name, photo: account.photo },
    identities: identities.results.map(({ provider, email }) => ({ provider, email })),
  };
}

/**
 * Removes the account, its identities and sessions, and its storage first, as it always has. Destroyed
 * storage stays closed, so a sync already past signing in can't fill it again. When D1 fails, it's
 * opened again for the account that's still there.
 */
export async function deleteAccount(db: Db, store: Store, accountId: string): Promise<void> {
  await store.destroy(accountId);
  try {
    await db.batch([
      db.prepare('DELETE FROM session WHERE account_id = ?').bind(accountId),
      db.prepare('DELETE FROM account WHERE id = ?').bind(accountId),
    ]);
  } catch (e) {
    await reopenIfKept(db, store, accountId);
    throw e;
  }
}

/**
 * Records an Apple sign-in's nonce; false when it was used before, which makes the sign-in a replay.
 * A nonce is forgotten only once its token can no longer verify.
 */
export async function useNonce(db: Db, hash: string, usableUntil: number, now: number): Promise<boolean> {
  try {
    await db.batch([
      db.prepare('DELETE FROM used_nonce WHERE expires_at < ?').bind(now),
      db.prepare('INSERT INTO used_nonce (hash, expires_at) VALUES (?, ?)').bind(hash, usableUntil),
    ]);
    return true;
  } catch (e) {
    if (isUnique(e)) return false;
    throw e;
  }
}

export async function appleIdentity(
  db: Db,
  accountId: string,
): Promise<{ subject: string; refreshToken: string | null } | null> {
  const row = await db
    .prepare(`SELECT subject, refresh_token FROM identity WHERE account_id = ? AND provider = 'apple'`)
    .bind(accountId)
    .first<{ subject: string; refresh_token: string | null }>();
  return row ? { subject: row.subject, refreshToken: row.refresh_token } : null;
}

/**
 * Whether to exchange an Apple sign-in's code: no token yet, or one over a day old (which covers someone
 * who withdrew the app in Apple's settings and signed in again). Also when the identity is gone, so the
 * token obtained is withdrawn at once.
 */
export async function needsRefreshToken(db: Db, subject: string, now: number): Promise<boolean> {
  const row = await db
    .prepare(`SELECT refresh_token, refresh_token_at FROM identity WHERE provider = 'apple' AND subject = ?`)
    .bind(subject)
    .first<{ refresh_token: string | null; refresh_token_at: number | null }>();
  return !row?.refresh_token || row.refresh_token_at == null || now - row.refresh_token_at > DAY;
}

/** False when the identity is gone: the caller withdraws the token instead. */
export async function saveRefreshToken(db: Db, subject: string, token: string, now: number): Promise<boolean> {
  const { meta } = await db
    .prepare(`UPDATE identity SET refresh_token = ?, refresh_token_at = ? WHERE provider = 'apple' AND subject = ?`)
    .bind(token, now, subject)
    .run();
  return meta.changes > 0;
}
