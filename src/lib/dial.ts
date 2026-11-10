/** One turn of the rest dial, in seconds, and what one tick of it is worth. */
export const DIAL_TURN = 300;
export const DIAL_STEP = 5;

const FULL = 2 * Math.PI;

/** Where a touch is around the dial, `x` and `y` from its centre: 0 at the top, growing clockwise to 2π. */
export function dialAngle(x: number, y: number): number {
  'worklet';
  const angle = Math.atan2(x, -y);
  return angle < 0 ? angle + FULL : angle;
}

/** The time a touch at `angle` means. The top is both no time and a full turn: whichever is nearer `current`. */
export function dialSeconds(angle: number, current: number): number {
  'worklet';
  const seconds = Math.round(((angle / FULL) * DIAL_TURN) / DIAL_STEP) * DIAL_STEP;
  if (seconds === 0 || seconds === DIAL_TURN) return current > DIAL_TURN / 2 ? DIAL_TURN : 0;
  return seconds;
}

/**
 * The time after a finger moved from one angle to another, the short way round. It stops at `min`
 * and at a full turn, so dragging on past the top never jumps from one end to the other.
 */
export function dialDrag(seconds: number, from: number, to: number, min: number): number {
  'worklet';
  let turned = to - from;
  if (turned > Math.PI) turned -= FULL;
  else if (turned < -Math.PI) turned += FULL;
  return Math.min(Math.max(seconds + (turned / FULL) * DIAL_TURN, min), DIAL_TURN);
}

/** The whole tick nearest `seconds`. */
export function dialStep(seconds: number): number {
  'worklet';
  return Math.round(seconds / DIAL_STEP) * DIAL_STEP;
}
