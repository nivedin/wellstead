/** The first screen's lift. Its pictures are taken at the very moments a 60 Hz screen shows them: this many after the first. */
export const PULL = 75;

/** How long it takes, in milliseconds, up or down, and how long the bar rests on the floor between. */
export const PULL_MS = (PULL * 1000) / 60;
export const REST_MS = 160;

/** How far the bar is up in picture `i`: 0 on the floor, 1 held at the top. It starts and ends as a weight does. */
export const lifted = (i: number) => {
  'worklet';
  return (1 - Math.cos((Math.PI * i) / PULL)) / 2;
};

/** Which two of `stops`, in order, `at` is between, and how far on from the first. */
export function between(at: number, stops: number[]): [from: number, to: number, part: number] {
  'worklet';
  let to = 1;
  while (to < stops.length - 1 && stops[to] < at) to++;
  if (stops.length < 2) return [0, 0, 0];
  const part = (at - stops[to - 1]) / (stops[to] - stops[to - 1]);
  return [to - 1, to, Math.min(1, Math.max(0, part))];
}

/** How far the ends of the bar can hang below the hands before the plates leave the floor, and at the start of the lift and its end. */
const FLOOR = 1.7;
const MOST = 2.6;
const HELD = 1.7;

/** How far they hang in picture `i`, the hands `risen` points over where they were, `since` milliseconds after they stopped at the top. */
export function hang(i: number, risen: number, since: number): number {
  'worklet';
  const loaded = MOST + (HELD - MOST) * lifted(i);
  // At the top the weight carries on a little, and settles.
  const carries = i >= PULL ? 0.75 * Math.exp(-since / 150) * Math.sin(since / 46) : 0;
  return Math.min(FLOOR + risen, loaded) - carries;
}

/** How much brighter their muscles are, `since` they locked out. */
export function flare(i: number, since: number): number {
  'worklet';
  return i >= PULL ? 0.34 * (since / 110) * Math.exp(1 - since / 110) : 0;
}
