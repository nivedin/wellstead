/**
 * How the first screen opens out of the splash screen, by the milliseconds since that let go: its W goes up to become
 * the lamp of a dark room, the lamp comes on, and in its light someone pulls a bar off the floor.
 */

/** The splash screen's own picture stays for this long. */
const HOLD = 260;
/** How long the W takes to its place. */
const FLIES = 900;
/** The light reaches the room from here. */
export const LIGHT = 680;
/** When the lift starts. */
export const PULL_AT = 1120;
/** When all but the lift is there. */
export const OPENED = 2100;

/** A curve as CSS writes one, `cubic-bezier(x1, y1, x2, y2)`, at `x`. */
export function curve(x: number, x1: number, y1: number, x2: number, y2: number): number {
  'worklet';
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 18; i++) {
    const t = (low + high) / 2;
    if (3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t < x) low = t;
    else high = t;
  }
  const t = (low + high) / 2;
  return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
}
const comes = (x: number) => {
  'worklet';
  return curve(x, 0.3, 0, 0.3, 1);
};
const settles = (x: number) => {
  'worklet';
  return curve(x, 0.23, 1, 0.32, 1);
};

/** How far `ms` is from `from`, `long` later being all of it. */
const share = (ms: number, from: number, long: number) => {
  'worklet';
  return Math.min(1, Math.max(0, (ms - from) / long));
};

/** How bright the logo's own light is once the room is lit: it comes on brighter. */
export const GLOWS = 0.55;

export type Opening = {
  /** How much of the splash screen's colour is over the room. */
  cover: number;
  /** How far the W is from the splash screen's place to its own. */
  flown: number;
  /** How much of it is still the splash screen's, flat and white, and how much the lamp, over that. */
  flat: number;
  glass: number;
  /** How lit the room is, and how much light there is round the logo. */
  lamp: number;
  glow: number;
};

export function opening(ms: number): Opening {
  'worklet';
  const flight = share(ms, HOLD, FLIES);
  const on = share(ms, LIGHT + 100, 715);
  const down = share(ms, LIGHT + 815, 585);
  return {
    cover: 1 - curve(share(ms, HOLD, 620), 0.4, 0, 0.2, 1),
    flown: curve(flight, 0.32, 0.72, 0, 1),
    flat: 1 - share(flight, 0.74, 0.08),
    glass: share(flight, 0.2, 0.52),
    lamp: comes(share(ms, LIGHT, 900)),
    glow: settles(on) * (1 - (1 - GLOWS) * comes(down)),
  };
}

/** How far the page's words are in, the first of them first. */
export function said(ms: number, place: number): number {
  'worklet';
  return settles(share(ms, LIGHT + 70 * place, 620));
}
