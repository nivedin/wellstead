import { CHARACTERS } from '../one/figures';

/** Read everywhere as only setting a number's figures apart. */
const NARROW = '\u202f';

/** How the phone's language breaks up a long number: what it puts between, from how many figures on, and whether every two after the first three. */
export type Grouping = { mark: string; from: number; pairs: boolean };

export function groupingOf(locale?: string): Grouping {
  const long = (1234567).toLocaleString(locale);
  const mark = (long.match(/\D/)?.[0] ?? '').replace("'", '’');
  return {
    // Only what the stage's type has, and never a point: what's after one is drawn small, as tenths are.
    mark: mark === '' ? '' : mark !== '.' && CHARACTERS.includes(mark) ? mark : NARROW,
    from: /\D/.test((1234).toLocaleString(locale)) ? 4 : 5,
    pairs: long.split(/\D/)[0].length === 2,
  };
}

/** A whole number as it's read, "8,432": in a worklet, so it can count. */
export function grouped(value: number, { mark, from, pairs }: Grouping): string {
  'worklet';
  const figures = String(Math.round(value));
  if (figures.length < from || mark === '') return figures;
  let at = figures.length - 3;
  let text = figures.slice(at);
  while (at > 0) {
    const next = Math.max(0, at - (pairs ? 2 : 3));
    text = figures.slice(next, at) + mark + text;
    at = next;
  }
  return text;
}
