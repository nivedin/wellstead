import { decodeJwt, importPKCS8, SignJWT } from 'jose';

import { isPlusProduct, type PlusProduct } from '../../src/lib/plus-protocol';

/**
 * Apple's App Store Server API, which the server asks about a subscription itself. What Apple answers over HTTPS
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

/** A Plus subscription as Apple describes it now. */
export type AppleSubscription = {
  originalTransactionId: string;
  product: PlusProduct;
  environment: 'Production' | 'Sandbox';
  /** The token the purchase was made with, which names the account it was bought for. */
  appAccountToken: string | null;
  /** When it stops giving Plus: the end of what was paid for, or of its grace period; 0 once refunded. */
  activeUntil: number;
  renews: boolean;
};

/** Apple's answer about a transaction: its subscription, none it knows of, or no answer to be had now. */
export type LookUp = AppleSubscription | 'unknown' | 'unavailable';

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

/** One of the subscriptions in Apple's answer, if it's Plus in this app. */
function subscriptionOf(entry: unknown, bundleId: string): AppleSubscription | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const { status, signedTransactionInfo, signedRenewalInfo } = entry as Record<string, unknown>;
  const transaction = payloadOf(signedTransactionInfo);
  if (!transaction || transaction.bundleId !== bundleId || !isPlusProduct(transaction.productId)) return null;
  const original = transactionId(transaction.originalTransactionId);
  if (!original) return null;
  const renewal = payloadOf(signedRenewalInfo);
  const expires = millis(transaction.expiresDate);
  const refunded = status === REVOKED || transaction.revocationDate != null;
  return {
    originalTransactionId: original,
    product: transaction.productId,
    environment: transaction.environment === 'Sandbox' ? 'Sandbox' : 'Production',
    appAccountToken: typeof transaction.appAccountToken === 'string' ? transaction.appAccountToken.toLowerCase() : null,
    activeUntil: refunded
      ? 0
      : status === GRACE_PERIOD
        ? Math.max(expires, millis(renewal?.gracePeriodExpiresDate))
        : expires,
    renews: renewal?.autoRenewStatus === 1,
  };
}

/** The Plus subscription in Apple's answer that runs longest, if there's one. */
function plusIn(body: unknown, bundleId: string): AppleSubscription | null {
  const groups = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(groups)) return null;
  const found = groups
    .flatMap((group) => {
      const last = (group as { lastTransactions?: unknown } | null)?.lastTransactions;
      return Array.isArray(last) ? last : [];
    })
    .map((entry) => subscriptionOf(entry, bundleId))
    .filter((s): s is AppleSubscription => s !== null);
  return found.sort((a, b) => b.activeUntil - a.activeUntil)[0] ?? null;
}

type Options = { fetcher?: typeof fetch; now?: number };

/** How long Apple gets to answer one request. */
const TIMEOUT = 10_000;
/**
 * Longer than Apple takes to answer as a rule. A request still unanswered by then gets a second beside it: now and
 * then one gets no answer at all, and the next is answered at once.
 */
export const HEDGE = 1_500;

/** Asks Apple, twice at most: beside a request slow to answer, or at once after one that failed. */
function ask(fetcher: typeof fetch, url: string, headers: Record<string, string>): Promise<Response> {
  return new Promise((resolve, reject) => {
    let sent = 0;
    let failed = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const send = () => {
      clearTimeout(timer);
      sent += 1;
      fetcher(url, { headers, signal: AbortSignal.timeout(TIMEOUT) }).then(
        (response) => {
          clearTimeout(timer);
          resolve(response);
        },
        (error) => {
          failed += 1;
          if (sent < 2) send();
          else if (failed === 2) reject(error);
        },
      );
    };
    send();
    timer = setTimeout(send, HEDGE);
  });
}

/**
 * What Apple says about the subscription a transaction belongs to. Production first: one it doesn't know may be
 * the sandbox's, as App Review's and test purchases are. Never throws.
 */
export async function lookUp(
  config: AppStoreConfig,
  transaction: string,
  { fetcher = fetch, now = Date.now() }: Options = {},
): Promise<LookUp> {
  let token;
  try {
    token = await apiToken(config, now);
  } catch {
    console.error('App Store key unusable');
    return 'unavailable';
  }
  for (const base of [PRODUCTION, SANDBOX]) {
    let response;
    try {
      response = await ask(fetcher, `${base}/inApps/v1/subscriptions/${encodeURIComponent(transaction)}`, {
        Authorization: `Bearer ${token}`,
      });
    } catch {
      console.error('App Store lookup failed: no answer');
      return 'unavailable';
    }
    // Not a transaction there: the sandbox's, or no one's.
    if (response.status === 404) continue;
    if (response.status === 400) return 'unknown';
    if (!response.ok) {
      console.error(`App Store lookup failed: ${response.status}`);
      return 'unavailable';
    }
    // Cut off as it came: no answer, not one that knows of no subscription.
    const body = await response.json().catch(() => undefined);
    if (body === undefined) {
      console.error('App Store lookup failed: answer cut off');
      return 'unavailable';
    }
    return plusIn(body, config.bundleId) ?? 'unknown';
  }
  return 'unknown';
}

/** Whether a request came from Apple's network, where App Store Server Notifications are sent from: 17.0.0.0/8. */
export function fromApple(ip: string | null): boolean {
  const v4 = ip?.split(':').pop() ?? '';
  const parts = v4.split('.');
  return parts.length === 4 && parts[0] === '17' && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) < 256);
}

/**
 * The original transaction an App Store Server Notification is about, read from it unchecked: it only says which
 * subscription to ask Apple about. Null for one that names none, such as Apple's test notification, or another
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
