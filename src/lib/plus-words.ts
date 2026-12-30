import { LIFETIME, type AiKind, type PlusProduct, type PlusStatus, type StoreName } from './plus-protocol';

/** Plus's features, in the order they're always listed, and what each does, for who can't see its picture. */
export const plusFeatures: readonly { kind: AiKind; name: string; does: string }[] = [
  { kind: 'program', name: 'Build My Program', does: 'Answer four questions. Train tomorrow.' },
  { kind: 'workout', name: 'AI Review', does: 'How it went, and what to do next time.' },
  { kind: 'photo', name: 'From a Photo', does: 'Point at the gym’s board. Start the workout.' },
  { kind: 'review', name: 'Weekly Review', does: 'Your week, with changes for the next.' },
  { kind: 'paste', name: 'Paste a Program', does: 'Any program as text, ready to train.' },
];

/** What each plan's called, what the button for it says, and how often it's paid. */
export const planWords: Record<PlusProduct, { title: string; buy: string; per: string }> = {
  'dailygoals.plus.lifetime': { title: 'Lifetime', buy: 'Buy Lifetime', per: 'once' },
  'dailygoals.plus.yearly': { title: 'Yearly', buy: 'Subscribe Yearly', per: 'a year' },
  'dailygoals.plus.monthly': { title: 'Monthly', buy: 'Subscribe Monthly', per: 'a month' },
};

export const planTitle = (product: PlusProduct) => planWords[product].title;

const longDay = (at: number, year: boolean) =>
  new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(year && { year: 'numeric' }) });

/**
 * When Plus is paid for again, once it's theirs: null for Lifetime. A plan that still renews beside that is said, as no
 * store cancels it for them. `price` is what it costs in `store`, this phone's.
 */
export function renewalOf({ plus, renewing }: PlusStatus, store: StoreName, price?: string): string | null {
  if (renewing) {
    const { product, until } = renewing;
    const day = longDay(until, product === 'dailygoals.plus.yearly');
    const here = renewing.store === store;
    if (here && price) return `${planTitle(product)} still renews, ${price} on ${day}.`;
    return `${planTitle(product)} still renews on ${day}${here ? '' : ` in ${renewing.store === 'google' ? 'Google Play' : 'the App Store'}`}.`;
  }
  if (!plus || plus.product === LIFETIME) return null;
  return `${plus.renews ? 'Renews on' : 'Runs to'} ${longDay(plus.until, true)}.`;
}
