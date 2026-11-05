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
