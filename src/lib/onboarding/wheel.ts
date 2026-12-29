/** What a wheel does once it's let go of: it runs on, slower and slower, and comes to rest on a mark. */

/** How long it takes to lose most of its speed, in ms, and the speed in marks a ms under which the nearest mark has it. */
const SLOWS = 230;
const CAUGHT = 1 / 260;
/** How long a mark takes to draw it in most of the way, and how near is there. */
const DRAWS = 55;
const THERE = 0.012;

export type Spin = { at: number; speed: number; on: boolean };

/** Where it is after so many ms more, from `at` at `speed`, between the first mark and the last. */
export function spin({ at, speed }: { at: number; speed: number }, ms: number, least: number, most: number): Spin {
  'worklet';
  const slower = speed * Math.exp(-ms / SLOWS);
  let to = at + slower * ms;
  if (to <= least || to >= most) return { at: Math.min(most, Math.max(least, to)), speed: 0, on: false };
  if (Math.abs(slower) >= CAUGHT) return { at: to, speed: slower, on: true };
  const mark = Math.min(most, Math.max(least, Math.round(to)));
  to += (mark - to) * (1 - Math.exp(-ms / DRAWS));
  return Math.abs(to - mark) < THERE ? { at: mark, speed: 0, on: false } : { at: to, speed: slower, on: true };
}
