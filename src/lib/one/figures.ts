import { STAGE } from './camera';

/** How wide each character of the big numbers is, as a share of the type's size: measured from the phone's own font. */
export type Widths = Record<string, number>;

/** Everything the big numbers are written with, for measuring. */
export const CHARACTERS = '0123456789.,:+−\u00a0\u202f’′″';

/** Drawn a little tighter than set, as type this large is. */
const TRACK = -0.036;
/** What comes after the point, against what's before it. */
export const SMALL = 0.46;
/** The top of a figure over its foot, as a share of its size. */
export const CAP = 0.705;

const DIGITS = '0123456789';

/** A digit's room where digits change in place: the widest one's. */
const slot = (widths: Widths) => {
  'worklet';
  return Math.max(...[...DIGITS].map((d) => widths[d])) + TRACK;
};
const wide = (text: string, widths: Widths) => {
  'worklet';
  return [...text].reduce((sum, c) => sum + (widths[c] ?? widths['0']) + TRACK, 0);
};

/** The number as it's drawn: large before the point, small after it. */
export const parts = (figures: string): [string, string] => {
  'worklet';
  const at = figures.indexOf('.');
  return at < 0 ? [figures, ''] : [figures.slice(0, at), figures.slice(at)];
};

/** The size of the number, where it starts, and where what follows its whole part does: the half, or the unit. */
export type Place = { size: number; x: number; col: number };

/**
 * Places the number in the middle, as large as `most` and the stage allow. `roomy` keeps room for two digits and a
 * half, so it stays where it is while the weight changes. A whole number is at most `room` wide, and `alone` with
 * nothing said beside it.
 */
export function place(figures: string, roomy: boolean, most: number, widths: Widths, room = 312, alone = false): Place {
  'worklet';
  const middle = STAGE.width / 2;
  const [whole, half] = parts(figures);
  const width = wide(whole, widths);
  if (!half && !roomy) {
    const size = Math.min(most, room / width);
    const w = width * size;
    // A number this wide gives the unit its room.
    const shift = w > 300 && !alone ? -14 : 0;
    return { size, x: middle - (w - TRACK * size) / 2 + shift, col: middle + w / 2 + 9 + shift };
  }
  const large = Math.max(Math.max(2, whole.length) * slot(widths), width);
  const small = (widths['.'] + widths['5'] * (half.length > 2 ? 2 : 1) + TRACK) * SMALL;
  const size = Math.min(most - 6, 344 / (large + small));
  const x = middle - ((large + small) * size) / 2 + (whole.length < 2 ? (slot(widths) * size) / 2 : 0);
  return { size, x, col: x + width * size };
}

/** One character of a number: what it is, where its left edge and foot are, and its size. */
export type Figure = { char: string; x: number; size: number };

/**
 * Whose places a number's figures take: its own, or while it counts to another, that one's as far as it's got. Figures
 * aren't all as wide, and a number going by quickly in its own would shake.
 */
export function seatsOf(figures: string, to: string): string {
  'worklet';
  return figures === to ? to : to.padStart(figures.length, '0').slice(-figures.length);
}

/** Each character's place, given the number's: its whole part, then its half from `col`. In the middle of its seat. */
export function spread(figures: string, { size, x, col }: Place, widths: Widths, seats: string = figures): Figure[] {
  'worklet';
  const placed: Figure[] = [];
  const point = figures.indexOf('.');
  const wide = (char: string) => widths[char] ?? widths['0'];
  let at = x;
  for (let i = 0; i < figures.length; i++) {
    const char = figures[i];
    const small = point >= 0 && i >= point;
    const by = small ? size * SMALL : size;
    if (i === point) at = col;
    placed.push({ char, x: at + ((wide(seats[i]) - wide(char)) / 2) * by, size: by });
    at += (wide(seats[i]) + (small ? TRACK / 2 : TRACK)) * by;
  }
  return placed;
}

/** What a number takes up from side to side, and what the point of one with a half does. */
export type Extent = { left: number; right: number; point: { left: number; right: number } | null };

export function extentOf(figures: string, roomy: boolean, most: number, widths: Widths): Extent {
  const drawn = spread(figures, place(figures, roomy, most, widths), widths);
  const ends = ({ char, x, size }: Figure) => ({ left: x, right: x + (widths[char] ?? widths['0']) * size });
  const point = drawn.find(({ char }) => char === '.');
  const [first, last] = [drawn[0], drawn[drawn.length - 1]];
  return { left: first ? first.x : 0, right: last ? ends(last).right : 0, point: point ? ends(point) : null };
}

/**
 * A clock in the middle of the stage at `size`, or as large as fits: each digit in a slot of its own, so the figures
 * keep still while it counts. The colon stands a little higher, between the digits.
 */
export function clockFigures(text: string, size: number, widths: Widths): (Figure & { lift: number })[] {
  'worklet';
  let digit = 0;
  for (const d of '0123456789') digit = Math.max(digit, widths[d]);
  digit += TRACK;
  const fit = size * Math.min(1, 330 / (text.length * digit * size));
  const room = (char: string) => (char === ':' ? widths[':'] + 0.02 : digit) * fit;
  let total = 0;
  for (const char of text) total += room(char);
  let at = STAGE.width / 2 - total / 2;
  const placed: (Figure & { lift: number })[] = [];
  for (const char of text) {
    const own = widths[char] * fit;
    placed.push({ char, x: at + (room(char) - own) / 2, size: fit, lift: char === ':' ? 0.062 * fit : 0 });
    at += room(char);
  }
  return placed;
}
