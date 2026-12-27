import { monthWeeks } from '../training';

/** How a year is set: so many months to a row, how far apart, how high a month's name is over its days, and a day's width and from one to the next. */
type Setting = { columns: number; gap: number; between: number; name: number; day: number; pitch: number };
export const settings = {
  /** Among other things on a page. */
  small: { columns: 4, gap: 18, between: 14, name: 25, day: 7, pitch: 11 },
  /** On its own. */
  large: { columns: 3, gap: 20, between: 22, name: 26, day: 10, pitch: 14 },
} satisfies Record<string, Setting>;

/** Every month has room for six weeks, so those beside each other stand level. */
const WEEKS = 6;

export type Studs = {
  columns: number;
  /** A month's width and height, and from one to the next. */
  month: { width: number; height: number; across: number; down: number };
  /** A day's width, and from one to the next. */
  day: number;
  pitch: number;
  /** How far under the month's top its days start. */
  under: number;
};

/** A year of days in a page so wide. `text` is how much larger than drawn the months' names are. */
export function studsIn(width: number, text = 1, { columns, gap, between, name, day, pitch }: Setting = settings.small): Studs {
  const month = (width - gap * (columns - 1)) / columns;
  const k = month / (6 * pitch + day);
  const under = name * text;
  const height = under + (WEEKS * pitch - (pitch - day)) * k;
  return { columns, month: { width: month, height, across: month + gap, down: height + between }, day: day * k, pitch: pitch * k, under };
}

/** Where the `i`th month of the year starts. */
export const monthAt = (i: number, { columns, month }: Studs) => ({
  x: (i % columns) * month.across,
  y: Math.floor(i / columns) * month.down,
});

/** The middle of each of a month's days, from where the month starts. */
export function daysOf(month: number, { day, pitch, under }: Studs): { day: number; x: number; y: number }[] {
  return monthWeeks(month).flatMap((week, row) =>
    week.flatMap((at, column) => (at === null ? [] : [{ day: at, x: column * pitch + day / 2, y: under + row * pitch + day / 2 }])),
  );
}
