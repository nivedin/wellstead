import type { Exercise, Unit } from '@/db/types';

/** A picture for the phone to draw: an exercise, the plates on each side of its bar, by night or by day. */
export type Order = {
  key: string;
  exercise: Pick<Exercise, 'name' | 'muscle'>;
  plates: number[];
  unit: Unit;
  dark: boolean;
};

export function orderOf({ name, muscle }: Order['exercise'], plates: number[], unit: Unit, dark: boolean): Order {
  // An empty bar is the same in either unit.
  const load = plates.length > 0 ? `${plates.join('+')} ${unit}` : '';
  return { key: [name, muscle, load, dark ? 'night' : 'day'].join('|'), exercise: { name, muscle }, plates, unit, dark };
}

/** How far an order has got: nothing yet, a first picture drawn quickly, the whole of it, and the rep from there. */
export type Progress = 'none' | 'quick' | 'still' | 'rep';
export type Job = { order: Order; kind: 'still' | 'rep' };

/**
 * What to draw next, of orders in the order they'll be seen. The first is on the screen or about to be, so its picture
 * goes before everything, then the rep it does when it's logged, and then the pictures after it.
 */
export function nextJob(orders: Order[], got: (key: string) => Progress, reps: boolean): Job | null {
  const undrawn = (order: Order) => got(order.key) === 'none' || got(order.key) === 'quick';
  const [first, ...later] = orders;
  if (!first) return null;
  if (undrawn(first)) return { order: first, kind: 'still' };
  if (reps && got(first.key) === 'still') return { order: first, kind: 'rep' };
  const order = later.find(undrawn);
  return order ? { order, kind: 'still' } : null;
}

/** Which finished pictures to let go, given oldest first: all but the ones asked for and the newest `keep` others. */
export function spare(keys: string[], orders: Order[], keep: number): string[] {
  const others = keys.filter((key) => !orders.some((order) => order.key === key));
  return others.slice(0, Math.max(0, others.length - keep));
}
