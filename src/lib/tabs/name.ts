import { SHEET } from './under';

/** What's on the bar's ends, which a name stands between. */
export type Load = 'loaded' | 'light' | 'bare' | 'rest';

/** The room between them, in millimetres along the bar from its middle. */
const rooms: Record<Load, readonly [number, number]> = {
  loaded: [-470, 556],
  light: [-590, 590],
  bare: [-600, 590],
  rest: [-560, 850],
};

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

/** The words in `count` lines, so the longest is as short as it can be. */
function broken(words: string[], count: number, wide: (text: string) => number): string[] {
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
export function written(name: string, load: Load, wide: (text: string) => number): Written {
  const [from, to] = rooms[load];
  const words = [...name.trim()].length > LONGEST ? `${[...name.trim()].slice(0, LONGEST).join('').trimEnd()}…`.split(/\s+/) : name.trim().split(/\s+/);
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

/** One figure of a clock on the sheet. */
export type Figure = { char: string; x: number; foot: number };

/**
 * A clock on the sheet, as large as it fits: each digit has a slot of its own, so it keeps still while it counts.
 * `widths` are the type's at size 1.
 */
export function clockOn(text: string, load: Load, widths: Record<string, number>): { size: number; figures: Figure[] } {
  'worklet';
  const [from, to] = rooms[load];
  let digit = 0;
  for (const d of '0123456789') digit = Math.max(digit, widths[d]);
  const room = (char: string) => (char === ':' ? widths[':'] + 0.02 : digit + TRACK);
  let total = 0;
  for (const char of text) total += room(char);
  const size = Math.min(LARGEST[0], (to - from) / total);
  let at = SHEET.width / 2 + (from + to) / 2 - (total * size) / 2;
  const figures: Figure[] = [];
  for (const char of text) {
    const slot = room(char) * size;
    figures.push({
      char,
      x: at + (slot - widths[char] * size) / 2,
      // The colon stands between the digits, not on their foot.
      foot: SHEET.height - size * (CLEAR + (char === ':' ? 0.062 : 0)),
    });
    at += slot;
  }
  return { size, figures };
}
