import { broken, short } from './name';

/** The largest a name is set in so many lines, on the 390-wide stage: one short word fills the page as two do. */
const LARGEST = [150, 128, 88, 66];
/** Smaller than this it wouldn't be what the page is about: a longer word is cut short. */
const LEAST = 30;
/** The largest a clock or a total is: always one line. */
export const FIGURES = 128;
/**
 * Letters this large are set closer than the type has them, by this share of its size, and a clock's figures a little.
 * On iOS Skia has the system's letters for small text at any size, and those stand wider apart.
 */
const IOS = process.env.EXPO_OS === 'ios';
export const CLOSER = IOS ? -0.105 : -0.05;
const CLOCK = IOS ? -0.065 : -0.05;
/** From one line's foot to the next's, as a share of the size; and where the letters are taller than Latin ones. */
const LINE = 0.8;
const TALL_LINE = 1.08;
/** A colon stands between the digits, not on their foot. */
const RAISED = 0.062;

/** Lines of giant letters: their size, and how far each one's foot is over the last one's. */
export type Letters = { size: number; lines: { text: string; over: number }[] };

/** Scripts that fill more of a line than Latin, Greek and Cyrillic do, and emoji. */
const tall = (text: string) => [...text].some((c) => (c >= '\u0590' && c < '\u1e00') || c >= '\u2190');

/** As much of a line as there's room for. */
function cut(line: string, room: number, wide: (text: string) => number): string {
  if (wide(line) <= room) return line;
  const letters = [...line];
  while (letters.length > 1 && wide(`${letters.join('')}…`) > room) letters.pop();
  return `${letters.join('').trimEnd()}…`;
}

/**
 * A name in as few lines as let it be large, one under the other. `room` is how wide they can be, `wide` how wide a
 * text is at size 1, and `k` how large the stage is.
 */
export function lettersOf(name: string, room: number, wide: (text: string) => number, k = 1): Letters {
  const words = short(name).split(/\s+/);
  let lines: string[] = [];
  let size = 0;
  for (let count = 1; count <= Math.min(LARGEST.length, words.length); count++) {
    const tried = broken(words, count, wide);
    const fits = Math.min(LARGEST[count - 1] * k, room / Math.max(...tried.map(wide), 1e-6));
    if (fits > size) [lines, size] = [tried, fits];
  }
  if (size < LEAST * k) {
    size = LEAST * k;
    lines = lines.map((line) => cut(line, room / size, wide));
  }
  const step = size * (tall(name) ? TALL_LINE : LINE);
  return { size, lines: lines.map((text, i) => ({ text, over: (lines.length - 1 - i) * step })) };
}

/** What a finished workout came to, on one line. */
export function totalOf(text: string, room: number, wide: (text: string) => number, k = 1): Letters {
  return { size: Math.min(FIGURES * k, room / Math.max(wide(text), 1e-6)), lines: [{ text, over: 0 }] };
}

/** One figure of a clock, from where the clock starts and over its foot. */
export type Figure = { char: string; x: number; over: number };

/** A clock, each digit in a slot of its own, so the rest keep still while one counts. `widths` are the type's at size 1. */
export function clockOf(text: string, room: number, widths: Record<string, number>, k = 1): { size: number; figures: Figure[] } {
  const digit = Math.max(...[...'0123456789'].map((d) => widths[d]));
  const slot = (char: string) => (char === ':' ? widths[char] : digit) + CLOCK;
  const total = [...text].reduce((sum, char) => sum + slot(char), 0) - CLOCK;
  const size = Math.min(FIGURES * k, room / total);
  // The first one's own edge is where it starts, however wide it is.
  let at = (widths[text[0]] - digit) / 2;
  const figures = [...text].map((char) => {
    const x = at + (slot(char) - CLOCK - widths[char]) / 2;
    at += slot(char);
    return { char, x: x * size, over: char === ':' ? RAISED * size : 0 };
  });
  return { size, figures };
}
