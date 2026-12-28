import { addDays, startOfDay, startOfWeek } from './days';

/** One finished workout, with what the stats need. */
export type TrainingEntry = { id: string; name: string; started_at: number; ended_at: number; volume_kg: number; reps: number };

/** Days trained this week against the plan: "2 of 4", or "2" with nothing planned. */
export const weekCount = (trained: number, planned: number) => (planned > 0 ? `${trained} of ${planned}` : String(trained));

/** The workouts in the week from `monday`. */
export function weekWorkouts(entries: TrainingEntry[], monday: number): TrainingEntry[] {
  const end = addDays(monday, 7);
  return entries.filter((e) => e.started_at >= monday && e.started_at < end);
}

/** The days with a workout in the week from `monday`, as local midnights. */
export const daysTrained = (entries: TrainingEntry[], monday: number): Set<number> =>
  new Set(weekWorkouts(entries, monday).map((e) => startOfDay(e.started_at)));

/** Each training day's workouts, keyed by local midnight, in the order they were done. */
export function workoutsByDay(entries: TrainingEntry[]): Map<number, TrainingEntry[]> {
  const days = new Map<number, TrainingEntry[]>();
  for (const entry of [...entries].sort((a, b) => a.started_at - b.started_at)) {
    const day = startOfDay(entry.started_at);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  return days;
}

/**
 * The planned days left this week, from `today` to Sunday, that have no workout yet: each local
 * midnight with its template's name. `planned` is by weekday, 0 being Sunday.
 */
export function plannedAhead(
  planned: Map<number, string>,
  trained: { has: (day: number) => boolean },
  today: number,
): Map<number, string> {
  const ahead = new Map<number, string>();
  for (let day = today; day < addDays(startOfWeek(today), 7); day = addDays(day, 1)) {
    const name = planned.get(new Date(day).getDay());
    if (name && !trained.has(day)) ahead.set(day, name);
  }
  return ahead;
}

/** Local midnight on the first of the month holding `at`. */
export function startOfMonth(at: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/** The first of the month `count` months on from the one starting `month`, or back with a negative count. */
export function addMonths(month: number, count: number): number {
  const d = new Date(month);
  return new Date(d.getFullYear(), d.getMonth() + count, 1).getTime();
}

/** The first of each month of the year holding `at`. */
export function yearMonths(at: number): number[] {
  const year = new Date(at).getFullYear();
  return Array.from({ length: 12 }, (_, month) => new Date(year, month, 1).getTime());
}

/** How many workouts each month holds, by the first of the month. */
export function countByMonth(workouts: { started_at: number }[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const w of workouts) {
    const month = startOfMonth(w.started_at);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return counts;
}

export type MonthTotals = { workouts: number; seconds: number; volumeKg: number; bests: number };

/** The workouts, time, volume and new bests of the month starting `month`. */
export function monthTotals(
  workouts: { started_at: number; ended_at: number | null; volume_kg: number; record_count: number }[],
  month: number,
): MonthTotals {
  const end = addMonths(month, 1);
  const totals: MonthTotals = { workouts: 0, seconds: 0, volumeKg: 0, bests: 0 };
  for (const w of workouts) {
    if (w.started_at < month || w.started_at >= end) continue;
    totals.workouts++;
    totals.seconds += ((w.ended_at ?? w.started_at) - w.started_at) / 1000;
    totals.volumeKg += w.volume_kg;
    totals.bests += w.record_count;
  }
  return totals;
}

/**
 * How far each total went past the month before's. Null where it didn't, and for every total when
 * the month before had no workouts, as there's nothing then to have beaten.
 */
export function monthGains(now: MonthTotals, before: MonthTotals): Record<keyof MonthTotals, number | null> {
  const gain = (key: keyof MonthTotals) => (before.workouts > 0 && now[key] > before[key] ? now[key] - before[key] : null);
  return { workouts: gain('workouts'), seconds: gain('seconds'), volumeKg: gain('volumeKg'), bests: gain('bests') };
}

/** A month's days as Monday-first weeks of seven. Days of the months around it are null. */
export function monthWeeks(month: number): (number | null)[][] {
  const start = new Date(month);
  const length = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const lead = (start.getDay() + 6) % 7;
  const cells: (number | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length }, (_, i) => addDays(month, i)),
  ];
  while (cells.length % 7 > 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** Kilograms lifted so far, by the same rule as History: finished sets, no warm-ups, assistance counts as zero. */
export function completedVolume(
  sets: { tag: string; weight_kg: number | null; reps: number | null; completed_at: number | null }[],
) {
  return sets.reduce(
    (total, s) =>
      s.completed_at == null || s.tag === 'warmup' ? total : total + Math.max(s.weight_kg ?? 0, 0) * (s.reps ?? 0),
    0,
  );
}
