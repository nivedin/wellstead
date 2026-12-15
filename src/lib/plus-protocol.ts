/**
 * What the phone and the server say to each other about paying for Wellstead Plus. The App Store sells it; the
 * server asks Apple about each purchase itself, so the phone's word is never taken for one.
 */

/** The kinds of AI request, each with one free try. */
export const aiKinds = ['program', 'review', 'paste'] as const;
export type AiKind = (typeof aiKinds)[number];

/** The App Store products that give Plus, the year first. */
export const plusProducts = ['dailygoals.plus.yearly', 'dailygoals.plus.monthly'] as const;
export type PlusProduct = (typeof plusProducts)[number];

/** Requests a month with Plus: a build, a review or an import is one each. */
export const PLUS_MONTHLY = 20;

export type PlusStatus = {
  /** Given to the App Store with a purchase, so Apple's record of it names this account. */
  token: string;
  /** The subscription, while it gives Plus. */
  plus: { product: PlusProduct; until: number; renews: boolean } | null;
  /** With Plus, the requests left this month, and when the month's next ones come. */
  left: number;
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
