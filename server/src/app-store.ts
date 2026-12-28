import { decodeJwt, importPKCS8, SignJWT } from 'jose';

import { FOREVER, isPlusProduct, LIFETIME } from '../../src/lib/plus-protocol';
import { ask } from './ask';
import { TEST_LIFETIME, type Billing, type LookUp, type StoreSubscription } from './plus';

/**
 * Apple's App Store Server API, which the server asks about a purchase itself. What Apple answers over HTTPS
 * is taken as true, so nothing the phone or a notification says about a purchase is taken on its word: either
 * only names a transaction to ask Apple about. Logs carry fixed text and Apple's HTTP status, never a
 * transaction id, token or Apple's answer.
 */

/** Worker secrets, from the App Store Connect In-App Purchase key. Not yet set while any is missing. */
export type AppStoreSecrets = { APP_STORE_KEY?: string; APP_STORE_KEY_ID?: string; APP_STORE_ISSUER_ID?: string };
export type AppStoreConfig = { key: string; keyId: string; issuerId: string; bundleId: string };

const PRODUCTION = 'https://api.storekit.apple.com';
const SANDBOX = 'https://api.storekit-sandbox.apple.com';

/** A subscription's status in Apple's answer. */
const REVOKED = 5;
const GRACE_PERIOD = 4;

/** Null while any secret is missing. */
export function appStoreConfig(env: AppStoreSecrets & { APPLE_CLIENT_ID: string }): AppStoreConfig | null {
  const { APP_STORE_KEY: key, APP_STORE_KEY_ID: keyId, APP_STORE_ISSUER_ID: issuerId, APPLE_CLIENT_ID: bundleId } = env;
  if (!key?.trim() || !keyId?.trim() || !issuerId?.trim() || !bundleId) return null;
  // A secret pasted with a space or line break around it still works.
  return { key: key.trim(), keyId: keyId.trim(), issuerId: issuerId.trim(), bundleId };
}

/** What Apple takes to answer: a JWT signed with the .p8 key, good for ten minutes. */
export async function apiToken(config: AppStoreConfig, now: number): Promise<string> {
  // A key pasted with its line breaks written out as \n still reads.
  const key = await importPKCS8(config.key.replace(/\\n/g, '\n').trim(), 'ES256');
  const seconds = Math.floor(now / 1000);
  return new SignJWT({ bid: config.bundleId })
    .setProtectedHeader({ alg: 'ES256', kid: config.keyId, typ: 'JWT' })
    .setIssuer(config.issuerId)
    .setIssuedAt(seconds)
    .setExpirationTime(seconds + 10 * 60)
    .setAudience('appstoreconnect-v1')
    .sign(key);
}

/**
 * A JWS's payload, unchecked. Only for what came straight from Apple over HTTPS, or to learn which transaction
 * to ask Apple about.
 */
export function payloadOf(jws: unknown): Record<string, unknown> | null {
  if (typeof jws !== 'string') return null;
  try {
    return decodeJwt(jws) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const millis = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const transactionId = (value: unknown) =>
  typeof value === 'string' && /^\d{1,24}$/.test(value) ? value : typeof value === 'number' ? String(value) : null;

const environmentOf = (transaction: Record<string, unknown>) =>
  transaction.environment === 'Sandbox' ? 'Sandbox' : 'Production';
/** The account a transaction was bought for, by its store token. */
const accountOf = ({ appAccountToken: token }: Record<string, unknown>) =>
  typeof token === 'string' ? token.toLowerCase() : null;

/** One of the subscriptions in Apple's answer, if it's Plus in this app, by its original transaction id. */
function subscriptionOf(entry: unknown, bundleId: string): StoreSubscription | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const { status, signedTransactionInfo, signedRenewalInfo } = entry as Record<string, unknown>;
  const transaction = payloadOf(signedTransactionInfo);
  if (typeof signedTransactionInfo !== 'string' || !transaction) return null;
  if (transaction.bundleId !== bundleId || !isPlusProduct(transaction.productId)) return null;
  const original = transactionId(transaction.originalTransactionId);
  if (!original) return null;
  const renewal = payloadOf(signedRenewalInfo);
  const expires = millis(transaction.expiresDate);
  const refunded = status === REVOKED || transaction.revocationDate != null;
  return {
    store: 'apple',
    id: original,
    product: transaction.productId,
    environment: environmentOf(transaction),
    accountToken: accountOf(transaction),
    replaces: null,
    activeUntil: refunded
      ? 0
      : status === GRACE_PERIOD
        ? Math.max(expires, millis(renewal?.gracePeriodExpiresDate))
        : expires,
    renews: renewal?.autoRenewStatus === 1,
    unacknowledged: false,
    receipt: signedTransactionInfo,
  };
}

/** Lifetime as Apple's signed `transaction` describes it. It has no status of its own: only a refund ends it, but for a test one. */
function lifetimeOf(signed: string, transaction: Record<string, unknown>): StoreSubscription | null {
  const original = transactionId(transaction.originalTransactionId) ?? transactionId(transaction.transactionId);
  if (!original) return null;
  const environment = environmentOf(transaction);
  const ends = environment === 'Sandbox' ? millis(transaction.originalPurchaseDate ?? transaction.purchaseDate) + TEST_LIFETIME : FOREVER;
  return {
    store: 'apple',
    id: original,
    product: LIFETIME,
    environment,
    accountToken: accountOf(transaction),
    replaces: null,
    activeUntil: transaction.revocationDate != null ? 0 : ends,
    renews: false,
    unacknowledged: false,
    receipt: signed,
  };
}

/** The Plus subscription in Apple's answer that runs longest, if there's one. */
function plusIn(body: unknown, bundleId: string): StoreSubscription | null {
  const groups = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(groups)) return null;
  const found = groups
    .flatMap((group) => {
      const last = (group as { lastTransactions?: unknown } | null)?.lastTransactions;
      return Array.isArray(last) ? last : [];
    })
    .map((entry) => subscriptionOf(entry, bundleId))
    .filter((s): s is StoreSubscription => s !== null);
  return found.sort((a, b) => b.activeUntil - a.activeUntil)[0] ?? null;
}

type Options = { fetcher?: typeof fetch; now?: number };

/**
 * What Apple says about the purchase a transaction belongs to: Lifetime, or a subscription as it stands now. The
 * transaction is asked about first, as Apple's answer about subscriptions is every one the person has in this app,
 * whichever of their transactions it's asked by. Production first: one it doesn't know may be the sandbox's, as App
 * Review's and test purchases are. Never throws.
 */
export async function lookUp(
  config: AppStoreConfig,
  transaction: string,
  { fetcher = fetch, now = Date.now() }: Options = {},
): Promise<LookUp> {
  let token: string;
  try {
    token = await apiToken(config, now);
  } catch {
    console.error('App Store key unusable');
    return 'unavailable';
  }
  /** Apple's answer; `missing` when it has no such transaction there. */
  const get = async (url: string): Promise<{ body: unknown } | 'missing' | 'unknown' | 'unavailable'> => {
    let response;
    try {
      response = await ask(fetcher, `${url}/${encodeURIComponent(transaction)}`, { Authorization: `Bearer ${token}` });
    } catch {
      console.error('App Store lookup failed: no answer');
      return 'unavailable';
    }
    if (response.status === 404) return 'missing';
    if (response.status === 400) return 'unknown';
    if (!response.ok) {
      console.error(`App Store lookup failed: ${response.status}`);
      return 'unavailable';
    }
    // Cut off as it came: no answer, not one that knows of no purchase.
    const body = await response.json().catch(() => undefined);
    if (body === undefined) {
      console.error('App Store lookup failed: answer cut off');
      return 'unavailable';
    }
    return { body };
  };
  for (const base of [PRODUCTION, SANDBOX]) {
    const found = await get(`${base}/inApps/v1/transactions`);
    // Not a transaction there: the sandbox's, or no one's.
    if (found === 'missing') continue;
    if (typeof found === 'string') return found;
    const signed = (found.body as { signedTransactionInfo?: unknown } | null)?.signedTransactionInfo;
    const info = payloadOf(signed);
    if (typeof signed !== 'string' || info?.bundleId !== config.bundleId || !isPlusProduct(info.productId)) return 'unknown';
    if (info.productId === LIFETIME) return lifetimeOf(signed, info) ?? 'unknown';
    const statuses = await get(`${base}/inApps/v1/subscriptions`);
    if (typeof statuses === 'string') return statuses === 'missing' ? 'unknown' : statuses;
    return plusIn(statuses.body, config.bundleId) ?? 'unknown';
  }
  return 'unknown';
}

/** The App Store, for the server's Plus. */
export function appleBilling(config: AppStoreConfig, { fetcher }: { fetcher?: typeof fetch } = {}): Billing {
  return { store: 'apple', lookUp: (transaction, now) => lookUp(config, transaction, { fetcher, now }) };
}

/** Whether a request came from Apple's network, where App Store Server Notifications are sent from: 17.0.0.0/8. */
export function fromApple(ip: string | null): boolean {
  const v4 = ip?.split(':').pop() ?? '';
  const parts = v4.split('.');
  return parts.length === 4 && parts[0] === '17' && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) < 256);
}

/**
 * The original transaction an App Store Server Notification is about, read from it unchecked: it only says which
 * purchase to ask Apple about. Null for one that names none, such as Apple's test notification, or another
 * app's.
 */
export function notifiedTransaction(body: unknown, bundleId: string): string | null {
  const signed = (body as { signedPayload?: unknown } | null)?.signedPayload;
  const data = payloadOf(signed)?.data;
  if (typeof data !== 'object' || data === null) return null;
  const { bundleId: about, signedTransactionInfo } = data as Record<string, unknown>;
  if (about !== bundleId) return null;
  return transactionId(payloadOf(signedTransactionInfo)?.originalTransactionId);
}
