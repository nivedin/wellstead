import type { Unit } from '@/db/types';

import { addDays, startOfDay, startOfWeek } from './days';
import { toDisplayWeight } from './units';

/** One finished workout, with what the stats need. */
export type TrainingEntry = { id: string; name: string; started_at: number; ended_at: number; volume_kg: number; reps: number };

export type TrainingMetric = 'duration' | 'volume' | 'reps';

const value = (entry: TrainingEntry, metric: TrainingMetric, unit: Unit) => {
  if (metric === 'duration') return (entry.ended_at - entry.started_at) / 3_600_000;
  return metric === 'volume' ? toDisplayWeight(entry.volume_kg, unit) : entry.reps;
};

/** Hours, volume or reps in each week that has any, from the week of `start` on, oldest first. */
export function weeklyTotals(entries: TrainingEntry[], metric: TrainingMetric, unit: Unit, start: number) {
  const weeks = new Map<number, number>();
  for (const entry of entries) {
    if (entry.started_at < start) continue;
    const week = startOfWeek(startOfDay(entry.started_at));
    weeks.set(week, (weeks.get(week) ?? 0) + value(entry, metric, unit));
  }
  return [...weeks].map(([week, total]) => ({ week, total })).sort((a, b) => a.week - b.week);
}

/** Weeks in a row with a workout. This week only adds to it: it isn't over until it's over. */
export function weekStreak(entries: TrainingEntry[], today: number): number {
  const weeks = new Set(entries.map((e) => startOfWeek(startOfDay(e.started_at))));
  let week = startOfWeek(today);
  if (!weeks.has(week)) week = addDays(week, -7);
  let streak = 0;
  while (weeks.has(week)) {
    streak++;
    week = addDays(week, -7);
  }
  return streak;
}

/** Whole days since the last workout: 0 if it was today, null if there hasn't been one. */
export function restDays(entries: TrainingEntry[], today: number): number | null {
  if (entries.length === 0) return null;
  const last = startOfDay(Math.max(...entries.map((e) => e.started_at)));
  return Math.round((today - last) / 86_400_000);
}

/** Each training day's workouts, keyed by local midnight, in the order they were done. */
export function workoutsByDay(entries: TrainingEntry[]): Map<number, TrainingEntry[]> {
  const days = new Map<number, TrainingEntry[]>();
  for (const entry of [...entries].sort((a, b) => a.started_at - b.started_at)) {
    const day = startOfDay(entry.started_at);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  return days;
}

/** Local midnight on the first of the month holding `at`. */
export function startOfMonth(at: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/** The first of every month from the one holding `first` to the one holding `last`. */
export function monthsBetween(first: number, last: number): number[] {
  const months: number[] = [];
  const d = new Date(startOfMonth(first));
  while (d.getTime() <= last) {
    months.push(d.getTime());
    d.setMonth(d.getMonth() + 1);
  }
  return months;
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
