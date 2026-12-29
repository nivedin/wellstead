/**
 * The large number, a place at a time. Each digit rolls to its next one like a meter's, the short way round, and its
 * places come and go as the number needs them.
 */

/** From the left: hundreds to ones, a point and the tenths, then feet and inches. */
const places = ['p2', 'p1', 'p0', 'dot', 'd1', 'foot', 'i1', 'i0', 'inch'] as const;
const signs: Record<string, string> = { dot: '.', foot: '′', inch: '″' };

export type Column = {
  /** What it always says, for what isn't a digit. */
  sign: string | null;
  /** The tenths and their point are written small. */
  small: boolean;
  /** Which digit it's on, between two while it rolls, and which it's rolling to: past 9 comes 0 again. */
  at: number;
  to: number;
  /** How much of it is there, how much is to be, and the room it takes. */
  there: number;
  want: number;
  room: number;
  /** How fast it rolls, in digits a millisecond. */
  speed: number;
};
/** `light` is how much of all of it is to be seen. */
export type Counter = { text: string; light: number; columns: Column[] };

/** How long a digit takes to be most of the way there, and a place, in ms. */
const ROLLS = 105;
const COMES = 80;
/** A new place starts this far below its digit. */
const BELOW = 3;
const DONE = 0.004;

export function newCounter(): Counter {
  'worklet';
  return {
    text: '',
    light: 1,
    columns: places.map((place) => ({
      sign: signs[place] ?? null,
      small: place === 'dot' || place === 'd1',
      at: 0,
      to: 0,
      there: 0,
      want: 0,
      room: 0,
      speed: 0,
    })),
  };
}

/** What each place says for a number as it's written: "173", "70.5" or "5′9″". Null where there's nothing. */
export function placesOf(text: string): (number | null)[] {
  'worklet';
  const shown: (number | null)[] = places.map(() => null);
  if (text === '') return shown;
  const [whole, inches] = text.split('′');
  const [units, tenths] = whole.split('.');
  // The last digit's in the last place, and the ones before it follow to the left.
  const write = (digits: string, last: number) => {
    for (let i = 0; i < digits.length; i++) shown[last - i] = Number(digits[digits.length - 1 - i]);
  };
  write(units.slice(-3), 2);
  if (tenths !== undefined) {
    shown[3] = 0;
    if (tenths !== '') shown[4] = Number(tenths[0]);
  }
  if (inches !== undefined) {
    shown[5] = 0;
    write(inches.replace('″', ''), 7);
    shown[8] = 0;
  }
  return shown;
}

/** No more of it is to be seen than this, as it stands. Left alone it comes back. */
export function hold(counter: Counter, most: number) {
  'worklet';
  counter.light = Math.min(counter.light, most);
}

/** The digit itself, however many times round. */
const digitAt = (at: number) => {
  'worklet';
  return ((at % 10) + 10) % 10;
};

/** Has it say `text`, rolling there, or `once` at once. Nothing at all fades where it stands. */
export function say(counter: Counter, text: string, once = false) {
  'worklet';
  if (text === counter.text && !once) return;
  const shown = placesOf(text);
  counter.columns.forEach((column, i) => {
    const digit = shown[i];
    column.want = digit === null ? 0 : 1;
    if (digit !== null && column.sign === null) {
      if (column.there < 0.05) column.at = counter.text === '' ? 0 : digit - BELOW;
      column.to = digit + 10 * Math.round((column.at - digit) / 10);
    }
    if (once) {
      column.at = column.to = digitAt(column.to);
      column.there = column.room = column.want;
      column.speed = 0;
    }
  });
  counter.text = text;
}

/** Moves it on by so many ms, and says whether that changed any of it. `still` changes the digits where they are. */
export function roll(counter: Counter, ms: number, still = false): boolean {
  'worklet';
  if (ms <= 0) return true;
  const rolls = still ? 1 : 1 - Math.exp(-ms / ROLLS);
  const comes = 1 - Math.exp(-ms / COMES);
  let changed = false;
  let any = false;
  for (const column of counter.columns) {
    const was = column.at;
    const had = column.there;
    column.at += (column.to - column.at) * rolls;
    column.there += (column.want - column.there) * comes;
    if (Math.abs(column.to - column.at) < DONE) column.at = column.to;
    if (Math.abs(column.want - column.there) < DONE) column.there = column.want;
    column.speed = still ? 0 : Math.abs(column.at - was) / ms;
    if (column.at !== was || column.there !== had) changed = true;
    // With no number to follow it nothing closes up: it fades as it stands.
    if (counter.text !== '') column.room = column.there;
    // Round again, where it says the same.
    if (column.at === column.to) column.at = column.to = digitAt(column.to);
    any ||= column.there > 0;
  }
  const lit = counter.light;
  counter.light = !any || 1 - lit < DONE ? 1 : lit + (1 - lit) * comes;
  return changed || counter.light !== lit;
}
