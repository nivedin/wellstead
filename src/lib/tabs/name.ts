import { SHEET } from './under';

/** The room between the bar's ends, in millimetres along it from its middle. */
const ROOM = [-600, 590] as const;

/** The most lines a name takes, and how large each number of them is at most. */
const LARGEST = [340, 165, 112];
/** Letters are set this much closer than the type has them, as a share of its size. */
export const TRACK = -0.032;
/** From one line's foot to the next's, as a share of the type's size. */
const LINE = 0.8;
/** How far over the bar the last line's foot is: a round letter reaches a little under it. */
const CLEAR = 0.0125;
/** A name longer than this is cut short: past it, it couldn't be read. */
const LONGEST = 60;

/** A name's lines on the sheet: how large, where the middle is, and where each one's foot is. */
export type Written = { size: number; middle: number; lines: { text: string; foot: number }[] };

/** A name with nothing round it, and no longer than can be read. */
export function short(name: string): string {
  const letters = [...name.trim()];
  return letters.length > LONGEST ? `${letters.slice(0, LONGEST).join('').trimEnd()}…` : letters.join('');
}

/** The words in `count` lines, so the longest is as short as it can be. */
export function broken(words: string[], count: number, wide: (text: string) => number): string[] {
  if (count === 1) return [words.join(' ')];
  let best: string[] = [];
  let least = Infinity;
  for (let i = 1; i <= words.length - count + 1; i++) {
    const lines = [words.slice(0, i).join(' '), ...broken(words.slice(i), count - 1, wide)];
    const longest = Math.max(...lines.map(wide));
    if (longest < least) [best, least] = [lines, longest];
  }
  return best;
}

/**
 * A name stood on the bar, as large as there's room for: on one line, or where that would make it small, on two or
 * three. `wide` is how wide a text is set at size 1.
 */
export function written(name: string, wide: (text: string) => number): Written {
  const [from, to] = ROOM;
  const words = short(name).split(/\s+/);
  let lines: string[] = [];
  let size = 0;
  for (let count = 1; count <= Math.min(LARGEST.length, words.length); count++) {
    // As large as it goes in so many lines: another could only make it smaller.
    if (count > 1 && size >= LARGEST[count - 1]) break;
    const tried = broken(words, count, wide);
    const fits = Math.min(LARGEST[count - 1], (to - from) / Math.max(...tried.map(wide), 1e-6));
    if (fits > size) [lines, size] = [tried, fits];
  }
  return {
    size,
    middle: SHEET.width / 2 + (from + to) / 2,
    lines: lines.map((text, i) => ({
      text,
      foot: SHEET.height - size * (CLEAR + (lines.length > 1 ? 0.02 : 0) + LINE * (lines.length - 1 - i)),
    })),
  };
}
