import { importPKCS8, jwtVerify, SignJWT, type JWTVerifyGetKey } from 'jose';

import { FOREVER, isPlusProduct, isPurchaseToken, LIFETIME, type PlusProduct } from '../../src/lib/plus-protocol';
import { ask } from './ask';
import { TEST_LIFETIME, type Billing, type LookUp, type StoreSubscription } from './plus';

/**
 * Google Play, which the server asks about a purchase itself through the Google Play Developer API, signed in as a
 * service account. What Google answers over HTTPS is taken as true, so nothing the phone or a notification says about a
 * purchase is taken on its word: either only names a purchase token to ask Google about. Logs carry fixed text and
 * Google's HTTP status, never a token or Google's answer.
 */

/** Worker secret: the service account's JSON key, from Google Cloud. Not yet set while missing. */
export type PlaySecrets = { PLAY_SERVICE_ACCOUNT?: string };
export type PlayConfig = { email: string; key: string; keyId: string | null };

/** The Android app, as Google Play knows it. */
export const PACKAGE = 'com.nivedin.dailygoals';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases`;
/** How long Google gets to answer a request the server can't send twice at once. */
const TIMEOUT = 10_000;

/** States in which a subscription gives Plus: a cancelled one runs to the end of what was paid for. */
const ENTITLED = new Set([
  'SUBSCRIPTION_STATE_ACTIVE',
  'SUBSCRIPTION_STATE_IN_GRACE_PERIOD',
  'SUBSCRIPTION_STATE_CANCELED',
]);

/** Null while the key is missing or unreadable. */
export function playConfig(env: PlaySecrets): PlayConfig | null {
  const raw = env.PLAY_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  try {
    const { client_email: email, private_key: key, private_key_id: keyId } = JSON.parse(raw) as Record<string, unknown>;
    if (typeof email !== 'string' || typeof key !== 'string') throw new Error('Not a service account key');
    return { email: email.trim(), key, keyId: typeof keyId === 'string' ? keyId : null };
  } catch {
    console.error('Google Play key unreadable');
    return null;
  }
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined;

/**
 * The subscription in Google's answer about `token`, if it's Plus. One resubscribed to outside the app names its
 * account, and the purchase it follows, only by the one that ran out.
 */
export function subscriptionOf(body: unknown, token: string, now: number): StoreSubscription | null {
  const items = field(body, 'lineItems');
  const plus = (Array.isArray(items) ? items : [])
    .map((item) => ({ item, product: field(item, 'productId'), expires: Date.parse(String(field(item, 'expiryTime'))) }))
    .filter((i): i is { item: unknown; product: PlusProduct; expires: number } => isPlusProduct(i.product))
    .map((i) => ({ ...i, expires: Number.isFinite(i.expires) ? i.expires : 0 }))
    .sort((a, b) => b.expires - a.expires)[0];
  if (!plus) return null;
  const outside = field(body, 'outOfAppPurchaseContext');
  const named =
    text(field(field(body, 'externalAccountIdentifiers'), 'obfuscatedExternalAccountId')) ??
    text(field(field(outside, 'expiredExternalAccountIdentifiers'), 'obfuscatedExternalAccountId'));
  const replaces = field(body, 'linkedPurchaseToken') ?? field(outside, 'expiredPurchaseToken');
  return {
    store: 'google',
    id: token,
    product: plus.product,
    environment: field(body, 'testPurchase') !== undefined ? 'Sandbox' : 'Production',
    accountToken: named?.toLowerCase() ?? null,
    replaces: isPurchaseToken(replaces) ? replaces : null,
    // On hold or paused it gives nothing now, though it may yet renew; refunded, Google ends it at once.
    activeUntil: ENTITLED.has(String(field(body, 'subscriptionState'))) ? plus.expires : Math.min(plus.expires, now),
    renews: field(field(plus.item, 'autoRenewingPlan'), 'autoRenewEnabled') === true,
    unacknowledged: field(body, 'acknowledgementState') === 'ACKNOWLEDGEMENT_STATE_PENDING',
    receipt: token,
  };
}

/**
 * Lifetime in Google's answer about `token`, a one-time purchase; null for another product, or while it isn't paid for
 * yet. Refunded, it gives nothing, whether or not Google took the product back too.
 */
export function lifetimeOf(body: unknown, token: string): StoreSubscription | null {
  const items = field(body, 'productLineItem');
  const item = (Array.isArray(items) ? items : []).find((i) => field(i, 'productId') === LIFETIME);
  const state = field(field(body, 'purchaseStateContext'), 'purchaseState');
  if (!item || (state !== 'PURCHASED' && state !== 'CANCELLED')) return null;
  const refunded = state === 'CANCELLED' || field(field(item, 'productOfferDetails'), 'refundableQuantity') === 0;
  const test = field(body, 'testPurchaseContext') !== undefined;
  const bought = Date.parse(String(field(body, 'purchaseCompletionTime')));
  return {
    store: 'google',
    id: token,
    product: LIFETIME,
    environment: test ? 'Sandbox' : 'Production',
    accountToken: text(field(body, 'obfuscatedExternalAccountId'))?.toLowerCase() ?? null,
    replaces: null,
    activeUntil: refunded ? 0 : test ? (Number.isFinite(bought) ? bought : 0) + TEST_LIFETIME : FOREVER,
    renews: false,
    unacknowledged: field(body, 'acknowledgementState') === 'ACKNOWLEDGEMENT_STATE_PENDING',
    receipt: token,
  };
}

type Options = { fetcher?: typeof fetch };

/**
 * Google Play, for the server's Plus: looks purchases up and acknowledges them. Keeps Google's access token for as long
 * as it lasts, so make one per isolate.
 */
export function playBilling(config: PlayConfig, { fetcher = fetch }: Options = {}): Billing {
  let access: { token: string; until: number } | null = null;

  /** An access token for the Google Play Developer API: the service account's signed claim, traded with Google. */
  const accessToken = async (now: number): Promise<string | null> => {
    if (access && access.until > now) return access.token;
    try {
      const key = await importPKCS8(config.key.replace(/\\n/g, '\n').trim(), 'RS256');
      const seconds = Math.floor(now / 1000);
      const assertion = await new SignJWT({ scope: SCOPE })
        .setProtectedHeader(config.keyId ? { alg: 'RS256', typ: 'JWT', kid: config.keyId } : { alg: 'RS256', typ: 'JWT' })
        .setIssuer(config.email)
        .setAudience(TOKEN_URL)
        .setIssuedAt(seconds)
        .setExpirationTime(seconds + 60 * 60)
        .sign(key);
      const response = await fetcher(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (!response.ok) {
        console.error(`Google sign-in for Google Play failed: ${response.status}`);
        return null;
      }
      const { access_token: token, expires_in: lasts } = (await response.json()) as Record<string, unknown>;
      if (typeof token !== 'string') throw new Error('No access token');
      // Traded again five minutes before Google says it runs out.
      access = { token, until: now + (typeof lasts === 'number' ? lasts : 3600) * 1000 - 5 * 60 * 1000 };
      return token;
    } catch {
      console.error('Google sign-in for Google Play failed: no answer');
      return null;
    }
  };

  /** Google's answer about a purchase token, asked of `kind`: null when it has none there. */
  const get = async (
    kind: 'subscriptionsv2' | 'productsv2',
    token: string,
    now: number,
  ): Promise<{ body: unknown } | null | 'unavailable'> => {
    const bearer = await accessToken(now);
    if (!bearer) return 'unavailable';
    let response;
    try {
      response = await ask(fetcher, `${API}/${kind}/tokens/${encodeURIComponent(token)}`, {
        Authorization: `Bearer ${bearer}`,
      });
    } catch {
      console.error('Google Play lookup failed: no answer');
      return 'unavailable';
    }
    // Not a token of this app's, or one whose purchase ran out more than 60 days ago.
    if (response.status === 400 || response.status === 404 || response.status === 410) return null;
    if (!response.ok) {
      // Signed in with a token Google no longer takes: the next request trades for a new one.
      if (response.status === 401) access = null;
      console.error(`Google Play lookup failed: ${response.status}`);
      return 'unavailable';
    }
    const body = await response.json().catch(() => undefined);
    if (body === undefined) {
      console.error('Google Play lookup failed: answer cut off');
      return 'unavailable';
    }
    return { body };
  };

  /**
   * What Google says about the purchase a token belongs to. The token doesn't say which kind it is, so one Google
   * doesn't know as a subscription is asked about as a one-time purchase. Never throws.
   */
  const lookUp = async (token: string, now: number): Promise<LookUp> => {
    if (!isPurchaseToken(token)) return 'unknown';
    const subscription = await get('subscriptionsv2', token, now);
    if (subscription === 'unavailable') return subscription;
    if (subscription) return subscriptionOf(subscription.body, token, now) ?? 'unknown';
    const product = await get('productsv2', token, now);
    if (product === 'unavailable') return product;
    return (product && lifetimeOf(product.body, token)) ?? 'unknown';
  };

  /** Tells Google the purchase is delivered, which it needs within three days or it refunds it. Never throws. */
  const acknowledge = async (subscription: StoreSubscription, now: number): Promise<void> => {
    const bearer = await accessToken(now);
    if (!bearer) return;
    const kind = subscription.product === LIFETIME ? 'products' : 'subscriptions';
    const url = `${API}/${kind}/${subscription.product}/tokens/${encodeURIComponent(subscription.id)}:acknowledge`;
    try {
      const response = await fetcher(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (!response.ok) console.error(`Google Play acknowledgement failed: ${response.status}`);
    } catch {
      console.error('Google Play acknowledgement failed: no answer');
    }
  };

  return { store: 'google', lookUp, acknowledge };
}

/**
 * Whether a push came from Google Play's notifications, through Pub/Sub: signed by Google for this endpoint, as the
 * service account the push subscription authenticates with, which is the one the server signs in to Google Play as.
 */
export async function fromPlay(
  authorization: string | null,
  endpoint: string,
  config: PlayConfig,
  keys: JWTVerifyGetKey,
  now: number,
): Promise<boolean> {
  const token = authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: endpoint,
      currentDate: new Date(now),
    });
    return payload.email === config.email && payload.email_verified === true;
  } catch {
    return false;
  }
}

/**
 * The purchase token a Google Play real-time developer notification is about, read from it unchecked: it only says
 * which purchase to ask Google about. Null for one that names none, such as Google's test notification, or
 * another app's.
 */
export function notifiedToken(body: unknown): string | null {
  const data = field(field(body, 'message'), 'data');
  if (typeof data !== 'string') return null;
  let notification: unknown;
  try {
    notification = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
  if (field(notification, 'packageName') !== PACKAGE) return null;
  const about =
    field(notification, 'subscriptionNotification') ??
    field(notification, 'oneTimeProductNotification') ??
    field(notification, 'voidedPurchaseNotification');
  const token = field(about, 'purchaseToken');
  return isPurchaseToken(token) ? token : null;
}
