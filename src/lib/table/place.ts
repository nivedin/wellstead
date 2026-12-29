/** The main button's height. */
const BUTTON = 64;
/** A set's row in the table, and the headings over the first. */
export const ROW = 44;
export const HEADS = 26;
/** What − and + on each side of the main button take of its width. */
export const BESIDE = 76;
/** Around the keys: over the first row and under the last. */
const KEYS = { over: 4, under: 10, rows: 4, tallest: 52, least: 44 };
/** What can stand over the button: a line of words, and a clock, which stands closer to a line than to the button. */
export const LINE = 44;
export const CLOCK = 108;
const CLOSER = 20;
/** How far the table takes to fade into the page, and how much of that is too faint to read. */
export const FALL = 72;
const FAINT = 48;

/** Where things are on the table's page, from its top, whatever the screen: see `frameOf`. */
export type Frame = {
  width: number;
  height: number;
  /** How much wider the page is than it was drawn. */
  k: number;
  head: number;
  strip: number;
  marks: number;
  list: number;
  go: number;
  /** A row of keys, and all of them. */
  key: number;
  pad: number;
};

/** What it has over it on iOS where that isn't the status bar: on a sheet, or under a row of its own. */
export const CLEAR = 5;

/**
 * The page on a screen this large with these insets: a header, a strip of numbers and the sets' marks at the top, the
 * main button at the foot, and the table in what's between. It was drawn for 390 × 844.
 */
export function frameOf({ width, height, top, bottom }: { width: number; height: number; top: number; bottom: number }): Frame {
  const go = height - Math.max(bottom + 6, 20) - BUTTON;
  const list = top + 117;
  // On a short screen the keys give way, so the row that's typed in still shows, and the one before it.
  const around = KEYS.over + KEYS.under;
  const most = (go - list - LINE - FAINT - 2 * ROW - around) / KEYS.rows;
  const key = Math.floor(Math.min(KEYS.tallest, Math.max(KEYS.least, most)));
  return {
    width,
    height,
    k: Math.min(width / 390, 1.25),
    head: top + 1,
    strip: top + 54,
    marks: top + 108,
    list,
    go,
    key,
    pad: key * KEYS.rows + around,
  };
}

/** What's over the button. */
export type Over = { keys: boolean; clock: boolean; line: boolean };

/** How much of the table that covers. The keys always have a line's room over them. */
export function covers({ pad }: Frame, { keys, clock, line }: Over): number {
  if (keys) return pad + LINE;
  if (clock) return line ? CLOCK + LINE - CLOSER : CLOCK;
  return line ? LINE : 0;
}

/** What can be read of the table with this much of it covered. */
export const roomOver = ({ go, list }: Frame, covered: number): number => {
  'worklet';
  return go - list - covered - FAINT;
};

/**
 * What the table has to show the set in hand in: over the keys, or over a clock and a line whether they're there or
 * not, so it needn't move again for a rest.
 */
export const roomFor = (frame: Frame, typing: boolean): number =>
  roomOver(frame, covers(frame, { keys: typing, clock: true, line: true }));

/** Where the set in hand is in the table, from its top: its row, and where its exercise starts and its sets end. */
export type Place = { row: number; top: number; end: number };

/** What the table goes on to: a set of the same exercise, the other exercise's turn in a superset, or the next one. */
export type Onto = 'set' | 'turn' | 'next';

/** Where the table can start: at the first of its `lines` from `y` on, so that none is cut in half, or at `to`. */
const lineFrom = (lines: number[], y: number, to: number) => Math.min(to, ...lines.filter((line) => line >= y));

/**
 * How far the table is scrolled, now at `y`, to have the set in hand in sight. It stays where it is while that shows:
 * for a turn with its exercise's name, and for the next exercise with all its sets. Else it goes to the name, though
 * for a turn no further than it takes, as the other exercise's comes after it. `lines` is where each line starts.
 */
export function standAt(room: number, y: number, { row, top, end }: Place, onto: Onto, lines: number[]): number {
  const foot = row + ROW + 4;
  const seen = (onto === 'set' ? row : top) >= y && (onto === 'next' ? end : foot) <= y + room;
  if (seen) return y;
  const least = foot - room;
  if (least > top) return lineFrom(lines, least, row);
  return onto === 'turn' && y < top ? lineFrom(lines, least, top) : top;
}

/** Whether a row can't be read, with the table scrolled to `y` and `room` of it showing. It takes a little more to be back. */
export function outOfSight(y: number, room: number, row: number, was: boolean): boolean {
  'worklet';
  const [middle, edge] = [row + ROW / 2 - y, was ? 10 : -10];
  return middle < edge || middle > room - edge;
}
