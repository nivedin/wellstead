/** Local midnight on the day of `at`. */
export function startOfDay(at: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Local midnight `days` days after `dayStart`; safe across daylight-saving changes. */
export function addDays(dayStart: number, days: number): number {
  const d = new Date(dayStart);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

/** Local midnight on the Monday of `dayStart`'s week. */
export function startOfWeek(dayStart: number): number {
  return addDays(dayStart, -((new Date(dayStart).getDay() + 6) % 7));
}

/** The day starting at `dayStart`, at the time of day `at` falls on: for logging to a past day now. */
export function sameTimeOn(dayStart: number, at: number): number {
  const day = new Date(dayStart);
  const time = new Date(at);
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    time.getHours(),
    time.getMinutes(),
    time.getSeconds(),
    time.getMilliseconds(),
  ).getTime();
}

/** The year of a day in another one than `now`, whose date alone would read as this year's. */
export function otherYear(at: number, now: number = Date.now()): number | null {
  const year = new Date(at).getFullYear();
  return year === new Date(now).getFullYear() ? null : year;
}

/** "Sat 7 Nov", with the year for a day in another year than `today`'s. */
export function formatDay(at: number, today: number): string {
  return new Date(at).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: otherYear(at, today) ? 'numeric' : undefined,
  });
}

/** A recent day by name: "Today", "Yesterday", then its date. */
export function recentDay(at: number, today: number): string {
  const day = startOfDay(at);
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  return formatDay(at, today);
}

/** How long ago a day was: "Today", "Yesterday", "5 days ago", then its date. */
export function daysAgo(at: number, today: number): string {
  const days = Math.round((today - startOfDay(at)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return days < 14 ? `${days} days ago` : formatDay(at, today);
}

/** The week's days as the locale names them, Monday first: "Mon", "M" or "Monday". */
/** The name of a weekday numbered as `Date.getDay` does, 0 for Sunday. */
export const weekdayName = (weekday: number, style: 'short' | 'narrow' | 'long' = 'short') =>
  weekdayNames(style)[(weekday + 6) % 7];

export function weekdayNames(style: 'short' | 'narrow' | 'long' = 'short'): string[] {
  // 1 January 2024 was a Monday.
  return Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: style }),
  );
}
