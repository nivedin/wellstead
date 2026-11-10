import { addDays } from './days';

/**
 * Health Connect's daily buckets as one total for each of `days` days from `firstDay`, oldest first.
 * A bucket starts at a local date and time with no zone, such as "2026-11-10T00:00", and a day
 * with no steps may have no bucket at all.
 */
export function stepsByDay(
  buckets: { startTime: string; total: number }[],
  firstDay: number,
  days: number,
): { day: number; value: number }[] {
  const totals = new Map<number, number>();
  for (const { startTime, total } of buckets) {
    const [year, month, date] = startTime.slice(0, 10).split('-').map(Number);
    const day = new Date(year, month - 1, date).getTime();
    totals.set(day, (totals.get(day) ?? 0) + total);
  }
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(firstDay, i);
    return { day, value: Math.round(totals.get(day) ?? 0) };
  });
}
