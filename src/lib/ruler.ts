/** A flick goes on this much longer, in seconds. */
const CARRY = 0.16;
/** Past an end it gives this much of the way. */
const GIVE = 0.25;

/** Where a ruler is for where a finger has it: with it, and past an end only some of the way. All in steps. */
export function stretched(at: number, first: number, last: number): number {
  'worklet';
  if (at < first) return first + (at - first) * GIVE;
  if (at > last) return last + (at - last) * GIVE;
  return at;
}

/** The step it stops on once it's let go, `speed` steps a second on its way. */
export function landing(at: number, speed: number, first: number, last: number): number {
  'worklet';
  const carried = at + (Number.isFinite(speed) ? speed * CARRY : 0);
  return Math.min(last, Math.max(first, Math.round(carried)));
}
