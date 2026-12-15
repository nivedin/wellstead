import { monthStart, nextMonth, PLUS_MONTHLY, isPlusProduct, type AppleClaim, type PlusStatus } from '../../src/lib/plus-protocol';

import type { Db } from './accounts';
import { lookUp, type AppleSubscription, type AppStoreConfig } from './app-store';

/**
 * Wellstead Plus: which account each App Store subscription belongs to, and what Apple last said about it. A
 * subscription belongs to the account its purchase named, by the account's store token, for good: a transaction id
 * proves nothing about who holds it, so it never moves to another. One naming no account, such as one bought with an
 * offer code, or whose account was deleted, goes to the first account that hands it over.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** How long Apple goes on trying to charge for a renewal that failed. */
const BILLING_RETRY = 60 * DAY;

type Options = { fetcher?: typeof fetch };

/** The id purchases give the App Store for the account, made the first time it's asked for. */
export async function storeToken(db: Db, accountId: string): Promise<string> {
  const row = await db
    .prepare('SELECT store_token FROM account WHERE id = ?')
    .bind(accountId)
    .first<{ store_token: string | null }>();
  if (row?.store_token) return row.store_token;
  const made = await db
    .prepare('UPDATE account SET store_token = COALESCE(store_token, ?2) WHERE id = ?1 RETURNING store_token')
    .bind(accountId, crypto.randomUUID())
    .first<{ store_token: string }>();
  if (!made) throw new Error('No such account');
  return made.store_token;
}

/** Whether the account has Plus, as Apple last said. */
export async function hasPlus(db: Db, accountId: string, now: number): Promise<boolean> {
  const row = await db
    .prepare('SELECT 1 FROM subscription WHERE account_id = ? AND active_until > ? LIMIT 1')
    .bind(accountId, now)
    .first();
  return row !== null;
}

/** Keeps what Apple said about a subscription, for the account it belongs to. */
async function save(db: Db, accountId: string, subscription: AppleSubscription, now: number): Promise<void> {
  const { originalTransactionId, product, environment, activeUntil, renews } = subscription;
  await db
    .prepare(
      `INSERT INTO subscription (original_transaction_id, account_id, product_id, environment, active_until, renews, checked_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
       ON CONFLICT (original_transaction_id) DO UPDATE SET
         account_id = ?2, product_id = ?3, environment = ?4, active_until = ?5, renews = ?6, checked_at = ?7`,
    )
    .bind(originalTransactionId, accountId, product, environment, activeUntil, renews ? 1 : 0, now)
    .run();
}

/** The account a subscription belongs to: the one it was given to, or else the one its purchase named. */
async function holderOf(db: Db, subscription: AppleSubscription): Promise<string | null> {
  const owner = await db
    .prepare('SELECT account_id FROM subscription WHERE original_transaction_id = ?')
    .bind(subscription.originalTransactionId)
    .first<{ account_id: string }>();
  if (owner) return owner.account_id;
  if (!subscription.appAccountToken) return null;
  const buyer = await db
    .prepare('SELECT id FROM account WHERE store_token = ?')
    .bind(subscription.appAccountToken)
    .first<{ id: string }>();
  return buyer?.id ?? null;
}

/**
 * Gives the account the subscription a purchase belongs to, as Apple describes it: `in_use` when it belongs to another
 * account, which keeps it; `unknown` when Apple knows of no Plus subscription for it.
 */
export async function claim(
  db: Db,
  config: AppStoreConfig,
  accountId: string,
  { transactionId }: AppleClaim,
  now: number,
  options: Options = {},
): Promise<'ok' | 'in_use' | 'unknown' | 'unavailable'> {
  const subscription = await lookUp(config, transactionId, { ...options, now });
  if (subscription === 'unknown' || subscription === 'unavailable') return subscription;
  const holder = await holderOf(db, subscription);
  if (holder && holder !== accountId) {
    await save(db, holder, subscription, now);
    return 'in_use';
  }
  await save(db, accountId, subscription, now);
  return 'ok';
}

/**
 * Asks Apple about a subscription again, keeping the answer for the account it belongs to, if any yet. False when
 * Apple couldn't be asked.
 */
export async function refresh(
  db: Db,
  config: AppStoreConfig,
  transactionId: string,
  now: number,
  options: Options = {},
): Promise<boolean> {
  const subscription = await lookUp(config, transactionId, { ...options, now });
  if (subscription === 'unavailable') return false;
  if (subscription === 'unknown') return true;
  const holder = await holderOf(db, subscription);
  if (holder) await save(db, holder, subscription, now);
  return true;
}

type Kept = { original_transaction_id: string; active_until: number; renews: number; checked_at: number };

/**
 * Whether to ask Apple about a subscription again: daily while it gives Plus, for refunds and cancellations; once it
 * runs out when it was to renew, and then hourly while Apple retries the charge. Apple's notifications usually bring
 * the news first.
 */
function due(kept: Kept, now: number): boolean {
  if (kept.active_until > now) return now - kept.checked_at > DAY;
  if (!kept.renews || kept.active_until < now - BILLING_RETRY) return false;
  return kept.checked_at < kept.active_until || now - kept.checked_at > HOUR;
}

/** Brings the account's subscriptions up to date with Apple where they're due. Never throws for Apple's sake. */
export async function bringUpToDate(
  db: Db,
  config: AppStoreConfig | null,
  accountId: string,
  now: number,
  options: Options = {},
): Promise<void> {
  if (!config) return;
  const { results } = await db
    .prepare('SELECT original_transaction_id, active_until, renews, checked_at FROM subscription WHERE account_id = ?')
    .bind(accountId)
    .all<Kept>();
  for (const kept of results) {
    if (due(kept, now)) await refresh(db, config, kept.original_transaction_id, now, options);
  }
}

/** What the phone is told about the account's Plus. */
export async function plusStatus(db: Db, accountId: string, now: number): Promise<PlusStatus> {
  const token = await storeToken(db, accountId);
  const subscription = await db
    .prepare(
      `SELECT product_id, active_until, renews FROM subscription WHERE account_id = ? AND active_until > ?
       ORDER BY active_until DESC LIMIT 1`,
    )
    .bind(accountId, now)
    .first<{ product_id: string; active_until: number; renews: number }>();
  const used = await db
    .prepare('SELECT COUNT(*) AS n FROM ai_request WHERE account_id = ? AND plus = 1 AND created_at >= ?')
    .bind(accountId, monthStart(now))
    .first<{ n: number }>();
  const { results } = await db
    .prepare('SELECT DISTINCT kind FROM ai_request WHERE account_id = ?')
    .bind(accountId)
    .all<{ kind: string }>();
  const tried = new Set(results.map((r) => r.kind));
  return {
    token,
    plus:
      subscription && isPlusProduct(subscription.product_id)
        ? { product: subscription.product_id, until: subscription.active_until, renews: subscription.renews === 1 }
        : null,
    left: Math.max(0, PLUS_MONTHLY - (used?.n ?? 0)),
    resets_at: nextMonth(now),
    free: { program: !tried.has('program'), review: !tried.has('review'), paste: !tried.has('paste') },
  };
}
