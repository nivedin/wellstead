import { monthWeeks } from '../training';

export const COLUMNS = 4;
const GAP = 18;
/** The month's name, over its days. */
const NAME = 25;
/** Every month has room for six weeks, so those beside each other stand level. */
const WEEKS = 6;
const BETWEEN = 14;
/** Seven days of 7 points, 4 apart. */
const WEEK = 73;
const DAY = 7;
const PITCH = 11;

export type Studs = {
  /** A month's width and height, and from one to the next. */
  month: { width: number; height: number; across: number; down: number };
  /** A day's width, and from one to the next. */
  day: number;
  pitch: number;
  /** How far under the month's top its days start. */
  under: number;
};

/** A year of days in a page so wide: twelve months, four to a row. `text` is how much larger than drawn their names are. */
export function studsIn(width: number, text = 1): Studs {
  const month = (width - GAP * (COLUMNS - 1)) / COLUMNS;
  const k = month / WEEK;
  const under = NAME * text;
  const height = under + (WEEKS * PITCH - (PITCH - DAY)) * k;
  return { month: { width: month, height, across: month + GAP, down: height + BETWEEN }, day: DAY * k, pitch: PITCH * k, under };
}

/** Where the `i`th month of the year starts. */
export const monthAt = (i: number, { month }: Studs) => ({ x: (i % COLUMNS) * month.across, y: Math.floor(i / COLUMNS) * month.down });

/** The middle of each of a month's days, from where the month starts. */
export function daysOf(month: number, { day, pitch, under }: Studs): { day: number; x: number; y: number }[] {
  return monthWeeks(month).flatMap((week, row) =>
    week.flatMap((at, column) => (at === null ? [] : [{ day: at, x: column * pitch + day / 2, y: under + row * pitch + day / 2 }])),
  );
}
