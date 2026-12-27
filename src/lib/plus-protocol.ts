/**
 * What the phone and the server say to each other about paying for Wellstead Plus. The App Store sells it on iPhone
 * and Google Play on Android; the server asks the store about each purchase itself, so the phone's word is never taken
 * for one.
 */

/** The kinds of AI request, each with one free try. `review` is the week's, `workout` one workout's. */
export const aiKinds = ['program', 'review', 'paste', 'photo', 'workout'] as const;
export type AiKind = (typeof aiKinds)[number];

/** The products that give Plus, in the order they're offered, by the same ids in both stores. */
export const plusProducts = ['dailygoals.plus.lifetime', 'dailygoals.plus.yearly', 'dailygoals.plus.monthly'] as const;
export type PlusProduct = (typeof plusProducts)[number];

/** Paid for once and never renewed; the others are subscriptions. */
export const LIFETIME = 'dailygoals.plus.lifetime' satisfies PlusProduct;
export type PlusPlan = Exclude<PlusProduct, typeof LIFETIME>;

/** When Lifetime stops giving Plus: never, as a date, so app versions from before it still read the answer. */
export const FOREVER = Date.UTC(9999, 11, 31);

/** Requests a month with Plus: a build, a weekly review or an import is one each. */
export const PLUS_MONTHLY = 20;
/** Reviews of a workout a month with Plus, on their own count: one after every workout would leave none for the rest. */
export const REVIEWS_MONTHLY = 30;

/** The stores Plus is sold in. */
export type StoreName = 'apple' | 'google';

export type PlusStatus = {
  /** Given to the store with a purchase, so the store's record of it names this account. */
  token: string;
  /** What gives Plus now, and the store it's from. Lifetime's `until` is `FOREVER`. */
  plus: { product: PlusProduct; until: number; renews: boolean; store: StoreName } | null;
  /** With Lifetime, the subscription that still renews beside it: a store never cancels one for Lifetime's sake. */
  renewing?: { product: PlusPlan; until: number; store: StoreName };
  /** With Plus, the requests left this month and the reviews of workouts, and when the month's next ones come. */
  left: number;
  reviews_left: number;
  resets_at: number;
  /** The free tries not yet used. */
  free: Record<AiKind, boolean>;
};

/** A purchase the phone hands over, by the App Store's id for it, which the server looks up with Apple. */
export type AppleClaim = { transactionId: string };

export function isAppleClaim(body: unknown): body is AppleClaim {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false;
  const { transactionId } = body as Record<string, unknown>;
  return typeof transactionId === 'string' && /^\d{1,24}$/.test(transactionId);
}

/** A purchase the phone hands over, by Google Play's token for it, which the server looks up with Google. */
export type GoogleClaim = { purchaseToken: string };

/** Google Play's purchase tokens: opaque, of letters, digits, dots, dashes and underscores. */
export const isPurchaseToken = (token: unknown): token is string =>
  typeof token === 'string' && /^[\w.-]{1,512}$/.test(token);

export function isGoogleClaim(body: unknown): body is GoogleClaim {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false;
  return isPurchaseToken((body as Record<string, unknown>).purchaseToken);
}

export function isPlusProduct(id: unknown): id is PlusProduct {
  return (plusProducts as readonly unknown[]).includes(id);
}

/** The start of the month `at` falls in, UTC, when Plus's requests count from. */
export function monthStart(at: number): number {
  const d = new Date(at);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

/** The start of the next month, UTC, when Plus's requests come back. */
export function nextMonth(at: number): number {
  const d = new Date(at);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}
