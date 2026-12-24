import type { Db } from './accounts';
import { refresh, storeToken, type Stores, type StoreSubscription } from './plus';

/**
 * RevenueCat, where the owner sees who subscribes, renews and cancels. It only looks on: the server still decides who has
 * Plus by asking the stores, and nothing here can keep a purchase from going through. RevenueCat gets a purchase as its
 * store describes it, under the account's store token, a random id: never a name, an email or the account's id. Logs
 * carry fixed text and RevenueCat's HTTP status, never a token, a purchase or its answer.
 *
 * Sent once per purchase; RevenueCat then follows it with the store itself. What it couldn't take is sent again daily.
 */

/**
 * Worker secrets, from RevenueCat's dashboard: a secret API key, and the address it takes Apple's notifications at.
 * Nothing is sent to RevenueCat while the key is missing.
 */
export type RevenueCatSecrets = { REVENUECAT_KEY?: string; REVENUECAT_APPLE_URL?: string };
export type RevenueCatConfig = {
  key: string;
  appleUrl: string | null;
  /** Accounts made before this are never sent: the policy they agreed to didn't name RevenueCat. */
  since: number;
};

const API = 'https://api.revenuecat.com/v1';
/** How long RevenueCat gets to answer. */
const TIMEOUT = 10_000;
/** The most purchases, and accounts to forget, that one daily run takes on. */
const DAILY = 50;

/** Null while the key, or a date to start from, is missing. */
export function revenueCatConfig(env: RevenueCatSecrets & { REVENUECAT_SINCE?: string }): RevenueCatConfig | null {
  const key = env.REVENUECAT_KEY?.trim();
  const since = Date.parse(env.REVENUECAT_SINCE ?? '');
  if (!key || !Number.isFinite(since)) return null;
  return { key, appleUrl: env.REVENUECAT_APPLE_URL?.trim() || null, since };
}

type Options = { fetcher?: typeof fetch };

/** Sends one request; its status, or null with no answer. Never throws. */
async function send(what: string, url: string, init: RequestInit, fetcher: typeof fetch): Promise<number | null> {
  try {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
    await response.body?.cancel();
    if (!response.ok && response.status !== 404) console.error(`RevenueCat ${what} failed: ${response.status}`);
    return response.status;
  } catch {
    console.error(`RevenueCat ${what} failed: no answer`);
    return null;
  }
}

const taken = (status: number | null) => status !== null && status >= 200 && status < 300;

/**
 * Tells RevenueCat about the purchase an account holds, unless it has it already or the account is from before
 * `since`. An account deleted meanwhile is forgotten again.
 */
export async function report(
  db: Db,
  config: RevenueCatConfig,
  accountId: string,
  subscription: StoreSubscription,
  now: number,
  { fetcher = fetch }: Options = {},
): Promise<void> {
  const waiting = await db
    .prepare(
      `SELECT 1 FROM subscription JOIN account ON account.id = subscription.account_id
       WHERE original_transaction_id = ? AND account_id = ? AND revenuecat_at IS NULL AND account.created_at >= ?`,
    )
    .bind(subscription.id, accountId, config.since)
    .first();
  if (!waiting) return;
  const customer = await storeToken(db, accountId);
  const status = await send(
    'purchase',
    `${API}/receipts`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.key}`,
        'Content-Type': 'application/json',
        'X-Platform': subscription.store === 'google' ? 'android' : 'ios',
      },
      body: JSON.stringify({
        app_user_id: customer,
        fetch_token: subscription.receipt,
        product_id: subscription.product,
      }),
    },
    fetcher,
  );
  if (status === 404) console.error('RevenueCat purchase failed: 404');
  if (!taken(status)) return;
  const marked = await db
    .prepare('UPDATE subscription SET revenuecat_at = ? WHERE original_transaction_id = ? AND account_id = ?')
    .bind(now, subscription.id, accountId)
    .run();
  if (marked.meta.changes > 0) return;
  await db.prepare('INSERT OR IGNORE INTO revenuecat_forget (customer, since) VALUES (?, ?)').bind(customer, now).run();
  await forgetDeleted(db, config, { fetcher });
}

/** Has RevenueCat delete the customers whose accounts are gone, keeping those it couldn't for the next time. */
export async function forgetDeleted(db: Db, config: RevenueCatConfig, { fetcher = fetch }: Options = {}): Promise<void> {
  const { results } = await db
    .prepare('SELECT customer FROM revenuecat_forget ORDER BY since LIMIT ?')
    .bind(DAILY)
    .all<{ customer: string }>();
  for (const { customer } of results) {
    const status = await send(
      'deletion',
      `${API}/subscribers/${encodeURIComponent(customer)}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${config.key}` } },
      fetcher,
    );
    // 404: it has no such customer, or no longer.
    if (!taken(status) && status !== 404) continue;
    await db.prepare('DELETE FROM revenuecat_forget WHERE customer = ?').bind(customer).run();
  }
}

/**
 * Asks the stores again about active purchases RevenueCat hasn't taken yet, those checked longest ago first: asking
 * passes each on to it (`Billing.kept`).
 */
export async function reportWaiting(db: Db, config: RevenueCatConfig, stores: Stores, now: number): Promise<void> {
  const { results } = await db
    .prepare(
      `SELECT original_transaction_id AS id, store FROM subscription JOIN account ON account.id = subscription.account_id
       WHERE revenuecat_at IS NULL AND active_until > ? AND account.created_at >= ? ORDER BY checked_at LIMIT ?`,
    )
    .bind(now, config.since, DAILY)
    .all<{ id: string; store: 'apple' | 'google' }>();
  for (const { id, store } of results) {
    const billing = stores[store];
    if (billing) await refresh(db, billing, id, now);
  }
}

/**
 * Passes one of Apple's notifications on to RevenueCat as it came, if it's about a purchase RevenueCat has: Apple sends
 * them to one address only, the server's. RevenueCat also asks Apple itself, so one it misses is only late.
 */
export async function passOn(
  db: Db,
  config: RevenueCatConfig,
  transaction: string,
  body: string,
  { fetcher = fetch }: Options = {},
): Promise<void> {
  if (!config.appleUrl) return;
  const has = await db
    .prepare('SELECT 1 FROM subscription WHERE original_transaction_id = ? AND revenuecat_at IS NOT NULL')
    .bind(transaction)
    .first();
  if (!has) return;
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body };
  if (!taken(await send('notification', config.appleUrl, init, fetcher))) {
    await send('notification', config.appleUrl, init, fetcher);
  }
}
