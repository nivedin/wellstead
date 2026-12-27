/**
 * The names under the body on Workout, in a row with the chosen one in the middle. `p` is which one that is, and lies
 * between two while a finger moves them.
 */

/** Between one name and the next. */
export const NAME_GAP = 26;
/** How far a finger goes for one place. */
const STEP = 190;
/** How far past either end they can be pulled, in places, and how far the row goes for one. */
const PAST = 0.25;
const PULL = 160;
/** What a finger's speed adds to how far it went: as far as it would have gone in this many seconds. */
const FLICK = 0.16;
/** A finger that went no further than this meant nothing by it. */
const MEANT = { body: 50, names: 40 };

const between = (v: number, least: number, most: number) => {
  'worklet';
  return Math.min(most, Math.max(least, v));
};

/** Where the middle of each name is in the row, by how wide they are. */
export function middlesOf(widths: number[]): number[] {
  let at = 0;
  return widths.map((width) => {
    const middle = at + width / 2;
    at += width + NAME_GAP;
    return middle;
  });
}

/** How far the row is moved for the `p`th name's middle to be where the row starts. */
export function rowAt(p: number, middles: number[]): number {
  'worklet';
  const last = middles.length - 1;
  if (last < 0) return 0;
  const near = between(p, 0, last);
  const i = Math.floor(near);
  const on = near - i;
  return -(middles[i] + (on > 0 ? (middles[i + 1] - middles[i]) * on : 0) + (p - near) * PULL);
}

/** How clear the `j`th name is. */
export function nameSeen(j: number, p: number): number {
  'worklet';
  return 0.3 + 0.7 * Math.max(0, 1 - 1.4 * Math.abs(j - p));
}

/** Whose name is `at` points from the middle. */
export function nameAt(at: number, p: number, middles: number[], widths: number[]): number | null {
  const along = at - rowAt(p, middles);
  const i = middles.findIndex((middle, j) => Math.abs(along - middle) <= (widths[j] + NAME_GAP) / 2);
  return i < 0 ? null : i;
}

/** Where they are with a finger `by` points from where it was put down, when they were at `from`. */
export function dragged(from: number, by: number, last: number): number {
  'worklet';
  return between(from - by / STEP, -PAST, last + PAST);
}

/**
 * Which one is chosen once the finger lets go, having gone `by` points at `speed` points a second with the `from`th
 * one chosen. On the body that's the one beside it at most; along the names it's as many on as the finger went.
 */
export function letGo(from: number, by: number, speed: number, last: number, on: keyof typeof MEANT): number {
  'worklet';
  const far = by + speed * FLICK;
  if (Math.abs(far) <= MEANT[on]) return from;
  const places = on === 'body' ? 1 : Math.max(1, Math.round(Math.abs(far) / STEP));
  return between(far < 0 ? from + places : from - places, 0, last);
}
