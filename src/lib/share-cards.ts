import type { ExerciseSession } from '@/db/exercises';
import type { ExerciseKind, Unit, WorkoutSet } from '@/db/types';
import type { FinishRecord, FinishSummary, WeekWorkout } from '@/db/workouts';

import { addDays, startOfDay, startOfWeek } from './days';
import { e1rm } from './progress';
import { formatSet, formatSetWithUnit } from './set-format';
import { weekCount, weekDays } from './today';
import { formatHoursMinutes, formatWeight, toDisplayWeight } from './units';

type Values = Pick<WorkoutSet, 'weight_kg' | 'reps' | 'seconds'>;

/** The cards a workout can be shared as. Muscles joins them once the body can be drawn for a picture. */
export type ShareCardId = 'record' | 'photo' | 'full' | 'shape' | 'sticker' | 'week';

export const cardNames: Record<ShareCardId, string> = {
  record: 'Record',
  photo: 'Photo',
  full: 'Full Workout',
  shape: 'Shape',
  sticker: 'Sticker',
  week: 'Week',
};

/** The cards in the order they're offered: Record only when the workout set one. */
export function cardOrder(hasRecord: boolean): ShareCardId[] {
  const all: ShareCardId[] = ['record', 'photo', 'full', 'shape', 'sticker', 'week'];
  return hasRecord ? all : all.filter((id) => id !== 'record');
}

/** The card the screen opens on: the record when there is one, else the card used last, else Shape. */
export function openingCard(order: ShareCardId[], last: string): ShareCardId {
  if (order.includes('record')) return 'record';
  return order.find((id) => id === last) ?? 'shape';
}

/** What a lift's line plots: estimated one-rep max, reps for bodyweight work, seconds for timed work. */
export function lineScore(set: Values, kind: ExerciseKind): number {
  if (kind === 'weight_reps') return e1rm(set.weight_kg ?? 0, set.reps ?? 0);
  if (kind === 'bodyweight_reps') return set.reps ?? 0;
  return set.seconds ?? 0;
}

/** The Record card's records: the heaviest first, as its hero, and up to two more. */
export function heroRecords(records: FinishRecord[]): FinishRecord[] {
  const rank = (r: FinishRecord) => (r.kind === 'weight_reps' ? 0 : r.kind === 'bodyweight_reps' ? 1 : 2);
  return [...records]
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (b.set.weight_kg ?? 0) - (a.set.weight_kg ?? 0) ||
        lineScore(b.set, b.kind) - lineScore(a.set, a.kind),
    )
    .slice(0, 3);
}

/** What a record beat its old best by: "+2.5 kg", "+2 reps", "+5 s". Null when nothing simple went up. */
export function recordGain(record: Pick<FinishRecord, 'kind' | 'set' | 'before'>, unit: Unit): string | null {
  const { set, before } = record;
  if (before.weight_kg == null && before.reps == null && before.seconds == null) return null;
  if (record.kind === 'duration') {
    const seconds = (set.seconds ?? 0) - (before.seconds ?? 0);
    return seconds > 0 ? `+${seconds} s` : null;
  }
  const kg = (set.weight_kg ?? 0) - (before.weight_kg ?? 0);
  if (toDisplayWeight(kg, unit) > 0) return `+${formatWeight(kg, unit)} ${unit}`;
  const reps = (set.reps ?? 0) - (before.reps ?? 0);
  return reps > 0 ? `+${reps} ${reps === 1 ? 'rep' : 'reps'}` : null;
}

export type WeekBest = { week: number; best: number };

/**
 * A lift's best in each of the `weeks` weeks up to the one holding `at`, oldest first, leaving out
 * weeks without it and anything done after `at`, so an older workout shows its records as they stood.
 * Null with fewer than three weeks to draw.
 */
export function weeklyBests(
  sessions: ExerciseSession[],
  kind: ExerciseKind,
  at: number,
  weeks = 10,
): WeekBest[] | null {
  const last = startOfWeek(startOfDay(at));
  const first = addDays(last, -7 * (weeks - 1));
  const bests = new Map<number, number>();
  for (const session of sessions) {
    if (session.ended_at > at) continue;
    const week = startOfWeek(startOfDay(session.ended_at));
    if (week < first) continue;
    const best = Math.max(0, ...session.sets.filter((s) => s.tag !== 'warmup').map((s) => lineScore(s, kind)));
    if (best > 0 && best > (bests.get(week) ?? 0)) bests.set(week, best);
  }
  if (bests.size < 3) return null;
  return [...bests].map(([week, best]) => ({ week, best })).sort((a, b) => a.week - b.week);
}

/** Where a week falls along the line, 0 for the first of `weeks` and 1 for the last. */
export function weekPlace(week: number, at: number, weeks = 10): number {
  const last = startOfWeek(startOfDay(at));
  return 1 - Math.round((last - week) / (7 * 86_400_000)) / (weeks - 1);
}

export type ShapeBar = {
  /** Which exercise: 0 for the first. */
  group: number;
  /** Weight × reps in kg; null for a set without weight, drawn as a short mark. */
  value: number | null;
  record: boolean;
};

/** Every set as a bar, grouped by exercise in order, for the Shape card. */
export function shapeBars(exercises: { sets: (Values & { id: string })[] }[], recordSetIds: string[]): ShapeBar[] {
  return exercises.flatMap(({ sets }, group) =>
    sets.map((set) => ({
      group,
      value: set.weight_kg && set.weight_kg > 0 && set.reps ? set.weight_kg * set.reps : null,
      record: recordSetIds.includes(set.id),
    })),
  );
}

/**
 * How many blocks a card shows when they're stacked with their bottoms at `bottoms`: all of them if
 * they fit in `room`, else as many as leave `more` for the line saying how many didn't.
 */
export function fitCount(bottoms: number[], room: number, more: number): number {
  if (bottoms.length === 0 || bottoms[bottoms.length - 1] <= room) return bottoms.length;
  const fits = bottoms.findIndex((bottom) => bottom > room - more);
  return Math.max(0, fits);
}

/** A set split for the cards, so its weight can carry a small unit: "80" "× 8", or no weight and "12 reps". */
export function setParts(set: Values, kind: ExerciseKind, unit: Unit): { weight: string | null; rest: string } {
  const text = formatSet(set, kind, unit);
  const at = text.indexOf(' × ');
  return at < 0 ? { weight: null, rest: text } : { weight: text.slice(0, at), rest: text.slice(at + 1) };
}

/** A workout's volume in the unit, rounded and grouped: "5,610". */
export function formatVolume(kg: number, unit: Unit): string {
  return Math.round(toDisplayWeight(kg, unit)).toLocaleString();
}

/** A duration as number and unit pairs for big type: "58" "min", or "1" "h" "25" "m". */
export function durationParts(seconds: number): [string, string][] {
  const total = Math.round(Math.max(0, seconds) / 60);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return [[String(minutes), 'min']];
  return minutes === 0
    ? [[String(hours), 'h']]
    : [
        [String(hours), 'h'],
        [String(minutes), 'm'],
      ];
}

/** What the workout added up to: "58min · 5,610 kg · 18 sets". */
export function statsLine(summary: Pick<FinishSummary, 'seconds' | 'volume_kg' | 'set_count'>, unit: Unit): string {
  return [
    formatHoursMinutes(summary.seconds),
    summary.volume_kg > 0 && `${formatVolume(summary.volume_kg, unit)} ${unit}`,
    `${summary.set_count} ${summary.set_count === 1 ? 'set' : 'sets'}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The workout in one line: "Push · 58min · 5,610 kg · 18 sets". */
export function summaryLine(
  summary: Pick<FinishSummary, 'name' | 'seconds' | 'volume_kg' | 'set_count'>,
  unit: Unit,
): string {
  return `${summary.name} · ${statsLine(summary, unit)}`;
}

/** The records, one a line: "Bench Press 85 kg × 6". */
export function recordsText(records: Pick<FinishRecord, 'name' | 'kind' | 'unit' | 'set'>[], unit: Unit): string {
  return records.map((r) => `${r.name} ${formatSetWithUnit(r.set, r.kind, r.unit ?? unit)}`).join('\n');
}

/** "15–21 Dec", in the phone's own order. */
export function weekRange(weekStart: number): string {
  const format = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
  const end = new Date(addDays(weekStart, 6));
  const start = new Date(weekStart);
  return typeof format.formatRange === 'function'
    ? format.formatRange(start, end)
    : `${format.format(start)} – ${format.format(end)}`;
}

export type ShareDay = {
  /** Trained, still planned, or neither: a planned day that passed untrained is never pointed out. */
  state: 'trained' | 'planned' | 'none';
  /** The first workout's name on a day trained. */
  name: string | null;
  /** The day of the workout being shared. */
  shared: boolean;
};

export type ShareWeek = {
  weekStart: number;
  /** It's the week that holds today. */
  current: boolean;
  days: ShareDay[];
  trained: number;
  planned: number;
  /** As Today's This Week says it: "3 of 4". */
  count: string | null;
  seconds: number;
  volume_kg: number;
  set_count: number;
};

/**
 * The week a workout was in, as Today's This Week has it: the same days, the same count. `planned`
 * holds the plan's weekdays, 0 for Sunday; `day` is the shared workout's, 0 for Monday.
 */
export function shareWeek(
  weekStart: number,
  today: number,
  workouts: WeekWorkout[],
  planned: Set<number>,
  day: number,
): ShareWeek {
  const trainedDays = [...new Set(workouts.map((w) => w.day))];
  const current = startOfWeek(today) === weekStart;
  const states = current ? weekDays(today, trainedDays, planned) : null;
  const days = Array.from({ length: 7 }, (_, i): ShareDay => {
    const trained = trainedDays.includes(i);
    const state = states?.[i];
    return {
      state: trained ? 'trained' : state === 'today' || state === 'next' ? 'planned' : 'none',
      name: workouts.find((w) => w.day === i)?.name ?? null,
      shared: i === day,
    };
  });
  const sum = (key: 'seconds' | 'volume_kg' | 'set_count') => workouts.reduce((total, w) => total + w[key], 0);
  return {
    weekStart,
    current,
    days,
    trained: trainedDays.length,
    planned: planned.size,
    count: weekCount(trainedDays.length, planned.size),
    seconds: sum('seconds'),
    volume_kg: sum('volume_kg'),
    set_count: sum('set_count'),
  };
}
