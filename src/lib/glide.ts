/** Something glides for this many times its own seconds, and then it's there and still. */
const OVER = 1.4;

const spring = (t: number) => {
  'worklet';
  const at = 2 * Math.PI * t;
  return 1 - (1 + at) * Math.exp(-at);
};

/** How much of its way something has glided, `ms` after it set off: quick at first, then settling, and never past. */
export function glided(ms: number, secs: number): number {
  'worklet';
  const t = ms / 1000 / secs;
  if (t <= 0) return 0;
  return t >= OVER ? 1 : spring(t) / spring(OVER);
}

export const mix = (from: number, to: number, share: number) => {
  'worklet';
  return from + (to - from) * share;
};

/** Halfway between two sizes is where it looks halfway. */
export const sized = (from: number, to: number, share: number) => {
  'worklet';
  return from * (to / from) ** share;
};

/** How far a value has come from one to another, from 0 to 1. */
export const between = (value: number, from: number, to: number) => {
  'worklet';
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
};

/**
 * A number of something that glides: `ms` after it set off it's on its way to where it's `thought` to be going, and
 * from when that's `known` on its way from there to where it is, the two at once. Before there's a thought it stays.
 */
export function along(ms: number, secs: number, from: number, thought: number | null, to: number | null, known: number): number {
  'worklet';
  const first = thought ?? from;
  const at = mix(from, first, glided(ms, secs));
  return to === null || known < 0 ? at : at + (to - first) * glided(ms - known, secs);
}

/** A line of giant letters goes aside first, and then up beside the one before it, so that they never touch. */
const ASIDE = 0.32;
const UP = { wait: 200, secs: 0.26 };
/** On the way back it comes down first, and then in under it. */
const DOWN = 0.3;
const IN = { wait: 160, secs: 0.3 };

/** How far one is beside the line before it, and how far up at its height, on the way to being one line with it, or back. */
export function beside(ms: number, joins: boolean): { aside: number; up: number } {
  'worklet';
  return joins
    ? { aside: glided(ms, ASIDE), up: glided(ms - UP.wait, UP.secs) }
    : { aside: 1 - glided(ms - IN.wait, IN.secs), up: 1 - glided(ms, DOWN) };
}

/**
 * Which of two pictures of the same thing is seen on its way from one to the other. It's best drawn as the larger of
 * them, so that takes over early when it grows and late when it shrinks; the one that comes is there before the other
 * goes, or both would be seen through.
 */
export function crossed(share: number, grows: boolean): { was: number; is: number } {
  'worklet';
  return grows
    ? { is: between(share, 0.04, 0.3), was: 1 - between(share, 0.2, 0.45) }
    : { is: between(share, 0.5, 0.8), was: 1 - between(share, 0.68, 0.96) };
}
