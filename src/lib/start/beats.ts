/** A workout counts down three beats of a second. */
export const BEATS = 3;
export const BEAT = 1000;
/** After the last of them, how long it takes for what they left to be gone. */
export const LEAVES = 500;

/** How much more of their light the muscles have after each beat, how hard it hits them, and how fast that settles. */
const FIRST = 0.35;
const MORE = 0.2;
const HIT = { least: 14, more: 10 };
const SPEED = (2 * Math.PI) / 0.5;

/**
 * How much more of their light the muscles show, `ms` into the count: they flare at each beat and settle a little
 * brighter than before it, and go back to their own after the last.
 */
export function flareAt(ms: number): number {
  'worklet';
  if (ms <= 0) return 0;
  const beat = Math.min(BEATS, Math.floor(ms / BEAT));
  const level = (n: number) => (n < 0 || n >= BEATS ? 0 : FIRST + n * MORE);
  const [from, to] = [level(beat - 1), level(beat)];
  const speed = beat < BEATS ? HIT.least + HIT.more * to : 0;
  const t = (ms - beat * BEAT) / 1000;
  return Math.max(0, to + (from - to + (speed + SPEED * (from - to)) * t) * Math.exp(-SPEED * t));
}
