import {
  aiKinds,
  isPlusProduct,
  LIFETIME,
  monthStart,
  nextMonth,
  PLUS_MONTHLY,
  REVIEWS_MONTHLY,
  type AiKind,
  type PlusProduct,
  type PlusStatus,
  type StoreName,
} from '../../src/lib/plus-protocol';

import type { Db } from './accounts';

/**
 * Wellstead Plus: which account each purchase of it belongs to, and what its store, the App Store or Google Play, last
 * said about it. Lifetime, paid for once, is kept as a subscription that never runs out and never renews. A subscription belongs to the account its purchase named, by the account's store token, for good: a
 * transaction id or purchase token proves nothing about who holds it, so it never moves to another. One naming no
 * account, such as one bought with an offer code, or whose account was deleted, goes to the account that held the
 * purchase it replaced, if any, or else to the first account that hands it over.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** How long a store goes on trying to charge for a renewal that failed: Apple's 60 days, Google's grace and hold. */
const BILLING_RETRY = 60 * DAY;

/** A Plus subscription, or Lifetime, as its store describes it now. */
export type StoreSubscription = {
  store: StoreName;
  /** What the store knows it by: Apple's original transaction id, or Google Play's purchase token. */
  id: string;
  product: PlusProduct;
  /** Sandbox for a test purchase: App Review's, TestFlight's, or a Google Play licence tester's. */
  environment: 'Production' | 'Sandbox';
  /** The store token the purchase was made with, which names the account it was bought for. */
  accountToken: string | null;
  /** On Google Play, the purchase this one took over from, as when someone subscribes again. */
  replaces: string | null;
  /** When it stops giving Plus: the end of what was paid for, or of its grace period; `FOREVER` for Lifetime; 0 once refunded. */
  activeUntil: number;
  renews: boolean;
  /** Google Play waits to hear it was delivered, and refunds it after three days without. */
  unacknowledged: boolean;
  /** The store's own record of it, for RevenueCat: Apple's signed transaction, or Google Play's purchase token. */
  receipt: string;
};

/** A store's answer about a purchase: its subscription, none it knows of, or no answer to be had now. */
export type LookUp = StoreSubscription | 'unknown' | 'unavailable';

/** A store the server asks about purchases, once its secrets are set. Neither function throws. */
export type Billing = {
  store: StoreName;
  lookUp: (id: string, now: number) => Promise<LookUp>;
  /** Tells the store a subscription has been delivered, where the store needs to hear it. */
  acknowledge?: (subscription: StoreSubscription, now: number) => Promise<void>;
  /** Hears of each subscription as it's kept, and the account holding it. Never waited for. */
  kept?: (accountId: string, subscription: StoreSubscription, now: number) => void;
};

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

/** Whether the account has Plus, as its store last said. */
export async function hasPlus(db: Db, accountId: string, now: number): Promise<boolean> {
  const row = await db
    .prepare('SELECT 1 FROM subscription WHERE account_id = ? AND active_until > ? LIMIT 1')
    .bind(accountId, now)
    .first();
  return row !== null;
}

/**
 * Keeps what the store said about a subscription, for the account it belongs to. RevenueCat has one that was another
 * account's as that one's: it's told again, for this one, and lets that customer go unless it holds another.
 */
async function save(db: Db, accountId: string, subscription: StoreSubscription, now: number): Promise<void> {
  const { store, id, product, environment, activeUntil, renews } = subscription;
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO revenuecat_forget (customer, since)
         SELECT store_token, ?3 FROM subscription JOIN account ON account.id = account_id
         WHERE original_transaction_id = ?1 AND account_id <> ?2 AND revenuecat_at IS NOT NULL AND store_token IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM subscription AS other WHERE other.account_id = account.id
             AND other.original_transaction_id <> ?1 AND other.revenuecat_at IS NOT NULL)`,
      )
      .bind(id, accountId, now),
    db
      .prepare(
        `INSERT INTO subscription (original_transaction_id, account_id, product_id, environment, active_until, renews, checked_at, store)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT (original_transaction_id) DO UPDATE SET
           account_id = ?2, product_id = ?3, environment = ?4, active_until = ?5, renews = ?6, checked_at = ?7, store = ?8,
           revenuecat_at = CASE WHEN account_id = ?2 THEN revenuecat_at END`,
      )
      .bind(id, accountId, product, environment, activeUntil, renews ? 1 : 0, now, store),
  ]);
}

/** Keeps what the store said for the account holding it, and tells the store it's delivered if the store waits to hear. */
async function keep(db: Db, billing: Billing, accountId: string, subscription: StoreSubscription, now: number) {
  await save(db, accountId, subscription, now);
  if (subscription.unacknowledged && subscription.activeUntil > now) await billing.acknowledge?.(subscription, now);
  billing.kept?.(accountId, subscription, now);
}

/** Who holds the subscription kept by `id`, if any account does. */
async function keptBy(db: Db, id: string): Promise<string | null> {
  const owner = await db
    .prepare('SELECT account_id FROM subscription WHERE original_transaction_id = ?')
    .bind(id)
    .first<{ account_id: string }>();
  return owner?.account_id ?? null;
}

/**
 * The account a subscription belongs to: the one its latest purchase named, else the one it was given to, else the one
 * that held the purchase it took over from. The purchase first: Apple keeps a subscription's id for good, so one bought
 * again signed in to another account still has the id the first was kept by.
 */
async function holderOf(db: Db, subscription: StoreSubscription): Promise<string | null> {
  if (subscription.accountToken) {
    const buyer = await db
      .prepare('SELECT id FROM account WHERE store_token = ?')
      .bind(subscription.accountToken)
      .first<{ id: string }>();
    if (buyer) return buyer.id;
  }
  const owner = await keptBy(db, subscription.id);
  if (owner) return owner;
  return subscription.replaces ? keptBy(db, subscription.replaces) : null;
}

/**
 * Gives the account the subscription a purchase belongs to, as its store describes it: `in_use` when it belongs to
 * another account, which keeps it; `unknown` when the store knows of no Plus subscription for it.
 */
export async function claim(
  db: Db,
  billing: Billing,
  accountId: string,
  id: string,
  now: number,
): Promise<'ok' | 'in_use' | 'unknown' | 'unavailable'> {
  const subscription = await billing.lookUp(id, now);
  if (subscription === 'unknown' || subscription === 'unavailable') return subscription;
  const holder = await holderOf(db, subscription);
  if (holder && holder !== accountId) {
    await keep(db, billing, holder, subscription, now);
    return 'in_use';
  }
  await keep(db, billing, accountId, subscription, now);
  return 'ok';
}

/**
 * Asks the store about a subscription again, keeping the answer for the account it belongs to, if any yet. False when
 * the store couldn't be asked.
 */
export async function refresh(db: Db, billing: Billing, id: string, now: number): Promise<boolean> {
  const subscription = await billing.lookUp(id, now);
  if (subscription === 'unavailable') return false;
  if (subscription === 'unknown') return true;
  const holder = await holderOf(db, subscription);
  if (holder) await keep(db, billing, holder, subscription, now);
  return true;
}

type Kept = { original_transaction_id: string; store: StoreName; active_until: number; renews: number; checked_at: number };

/**
 * Whether to ask the store about a subscription again: daily while it gives Plus, for refunds and cancellations; once
 * it runs out when it was to renew, and then hourly while the store retries the charge. The stores' notifications
 * usually bring the news first.
 */
function due(kept: Kept, now: number): boolean {
  if (kept.active_until > now) return now - kept.checked_at > DAY;
  if (!kept.renews || kept.active_until < now - BILLING_RETRY) return false;
  return kept.checked_at < kept.active_until || now - kept.checked_at > HOUR;
}

/**
 * How long Lifetime lasts when it was bought in a store's test environment, as in TestFlight or by a licence tester:
 * nobody paid for it.
 */
export const TEST_LIFETIME = 30 * DAY;

/** The stores whose secrets are set. */
export type Stores = Partial<Record<StoreName, Billing>>;

/** Brings the account's subscriptions up to date with their stores where they're due. Never throws for a store's sake. */
export async function bringUpToDate(db: Db, stores: Stores, accountId: string, now: number): Promise<void> {
  const { results } = await db
    .prepare(
      'SELECT original_transaction_id, store, active_until, renews, checked_at FROM subscription WHERE account_id = ?',
    )
    .bind(accountId)
    .all<Kept>();
  for (const kept of results) {
    const billing = stores[kept.store];
    if (billing && due(kept, now)) await refresh(db, billing, kept.original_transaction_id, now);
  }
}

/** What the phone is told about the account's Plus. */
export async function plusStatus(db: Db, accountId: string, now: number): Promise<PlusStatus> {
  const token = await storeToken(db, accountId);
  const active = await db
    .prepare(
      `SELECT product_id, store, active_until, renews FROM subscription WHERE account_id = ? AND active_until > ?
       ORDER BY active_until DESC`,
    )
    .bind(accountId, now)
    .all<{ product_id: string; store: StoreName; active_until: number; renews: number }>();
  const [plus, ...others] = active.results.flatMap(({ product_id: product, store, active_until: until, renews }) =>
    isPlusProduct(product) ? [{ product, until, renews: renews === 1, store }] : [],
  );
  const renewing =
    plus?.product === LIFETIME
      ? others.flatMap(({ product, until, renews, store }) =>
          renews && product !== LIFETIME ? [{ product, until, store }] : [],
        )[0]
      : undefined;
  const used = await db
    .prepare(
      `SELECT COUNT(*) FILTER (WHERE kind != 'workout') AS n, COUNT(*) FILTER (WHERE kind = 'workout') AS reviews
       FROM ai_request WHERE account_id = ? AND plus = 1 AND created_at >= ?`,
    )
    .bind(accountId, monthStart(now))
    .first<{ n: number; reviews: number }>();
  const { results } = await db
    .prepare('SELECT DISTINCT kind FROM ai_request WHERE account_id = ?')
    .bind(accountId)
    .all<{ kind: string }>();
  const tried = new Set(results.map((r) => r.kind));
  return {
    token,
    plus: plus ?? null,
    ...(renewing && { renewing }),
    left: Math.max(0, PLUS_MONTHLY - (used?.n ?? 0)),
    reviews_left: Math.max(0, REVIEWS_MONTHLY - (used?.reviews ?? 0)),
    resets_at: nextMonth(now),
    free: Object.fromEntries(aiKinds.map((kind) => [kind, !tried.has(kind)])) as Record<AiKind, boolean>,
  };
}
