/** A line of words that goes round: the one that's chosen starts at the margin, and the next ones are beside it. */
export type Line = {
  /** Where each word starts, and how wide it is. */
  starts: number[];
  wide: number[];
  /** How far it is once round, and how far past the margin a word is before it comes in again from the other side. */
  round: number;
  past: number;
};

/** From one word to the next. */
const GAP = 18;
/** What a word beside the chosen one keeps of its light. */
const DIM = 0.42;
/** A finger that went no further than this meant nothing by it, and its speed takes the line on for so many seconds. */
const MEANT = 40;
const RUNS = 0.08;

export function lineOf(wide: readonly number[]): Line {
  const starts = wide.map((_, i) => wide.slice(0, i).reduce((sum, own) => sum + own + GAP, 0));
  return { starts, wide: [...wide], round: starts[wide.length - 1] + wide[wide.length - 1] + GAP, past: Math.max(...wide) + GAP };
}

/** Where a word starts, from the margin, once the line has gone so far. */
export function leftOf(i: number, gone: number, { starts, round, past }: Line): number {
  'worklet';
  const left = (starts[i] - gone + past) % round;
  return (left < 0 ? left + round : left) - past;
}

/** How far the line has gone with this word at the margin, the short way round from where it is. */
export function goneTo(i: number, gone: number, { starts, round }: Line): number {
  'worklet';
  const far = starts[i] - gone;
  return gone + far - round * Math.round(far / round);
}

/** The word that's nearest the margin. */
export function nearestOf(gone: number, line: Line): number {
  'worklet';
  let nearest = 0;
  for (let i = 1; i < line.starts.length; i++)
    if (Math.abs(goneTo(i, gone, line) - gone) < Math.abs(goneTo(nearest, gone, line) - gone)) nearest = i;
  return nearest;
}

/**
 * Where the line comes to rest once a finger lets go of it: the `at`th word was the chosen one, the finger took the line from
 * `from` to `gone`, and it still has `speed`. A flick is one word on, however short, and it's more only when the finger went on.
 */
export function restOf(at: number, from: number, gone: number, speed: number, line: Line): number {
  'worklet';
  const ends = gone + speed * RUNS;
  const far = ends - from;
  if (Math.abs(far) <= MEANT) return goneTo(at, gone, line);
  const is = nearestOf(ends, line);
  const all = line.starts.length;
  return goneTo(is === at ? (at + (far > 0 ? 1 : -1) + all) % all : is, ends, line);
}

/** The word that's touched so far from the margin, or null. */
export function wordAt(x: number, gone: number, line: Line): number | null {
  'worklet';
  for (let i = 0; i < line.starts.length; i++) {
    const left = leftOf(i, gone, line);
    if (x >= left - GAP / 2 && x < left + line.wide[i] + GAP / 2) return i;
  }
  return null;
}

/** How much of its light a word has where it is: all of it at the margin, more the nearer it gets there from its place beside it, and none once it's gone by. */
export function lightOf(i: number, gone: number, line: Line): number {
  'worklet';
  const { wide } = line;
  const left = leftOf(i, gone, line);
  if (left < 0) return Math.max(0, 1 + left / (0.7 * wide[i]));
  return 1 - (1 - DIM) * Math.min(1, left / (wide[(i || wide.length) - 1] + GAP));
}
