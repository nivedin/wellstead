import type { Accent } from '@/constants/accents';
import type { ExerciseKind, SetTag, Unit } from '@/db/types';

import { addDays, startOfDay, startOfWeek } from './days';
import { namesWithoutEquipment } from './labels';
import { plannedDay } from './next-template';
import type { UpNextPick } from './recommend';
import { formatSetWithUnit } from './set-format';
import { weekStreak, type TrainingEntry } from './training';

/** What the home screen widgets show, written by the app and read by the native widgets. */
export type WidgetData = {
  /** The day this was written. A widget drops anything that only held for that day. */
  day: number;
  upNext: {
    label: string;
    name: string;
    exercises: string | null;
    reason: string | null;
    action: 'Start' | 'Resume';
    url: string;
  };
  week: {
    start: number;
    days: boolean[];
    count: number;
    streak: number;
    /** Monday first. Null with steps off, and left out until they've been read, so nothing flickers. */
    steps?: number[] | null;
    stepGoal: number;
  };
  colors: { fill: string; base: string; left: string; right: string; low: string };
};

type Next = UpNextPick<{ id: string; name: string; exercise_names: string | null }> | null;

type LiveSet = {
  tag: SetTag;
  weight_kg: number | null;
  reps: number | null;
  seconds: number | null;
  completed_at: number | null;
};
type LiveExercise = {
  superset_id: string | null;
  exercise: { name: string; kind: ExerciseKind; unit?: Unit | null };
  sets: LiveSet[];
};

const open = (entry: LiveExercise) => entry.sets.some((s) => s.completed_at == null);
const done = (entry: LiveExercise) => entry.sets.filter((s) => s.completed_at != null).length;

/** What's next in a workout: "Set 2 of 3 · 70 kg × 5", and its exercise. A superset takes turns. */
function nextSet(exercises: LiveExercise[], unit: Unit) {
  const first = exercises.find(open);
  if (!first) return null;
  const turns = first.superset_id ? exercises.filter((e) => e.superset_id === first.superset_id && open(e)) : [first];
  const entry = turns.reduce((a, b) => (done(b) < done(a) ? b : a));
  const set = entry.sets.find((s) => s.completed_at == null)!;
  const kind = entry.exercise.kind;
  const working = entry.sets.filter((s) => s.tag !== 'warmup');
  const place = set.tag === 'warmup' ? 'Warm-up' : `Set ${working.indexOf(set) + 1} of ${working.length}`;
  const filled = kind === 'duration' ? set.seconds != null : set.reps != null;
  const shown = formatSetWithUnit(set, kind, entry.exercise.unit ?? unit);
  return { name: entry.exercise.name, detail: filled ? `${place} · ${shown}` : place };
}

export function widgetData({
  next,
  active,
  log,
  today,
  unit,
  steps,
  stepGoal = 0,
  colors,
}: {
  next: Next;
  active: { name: string; exercises: LiveExercise[] } | null;
  log: TrainingEntry[];
  today: number;
  unit: Unit;
  steps?: { day: number; value: number }[] | null;
  stepGoal?: number;
  colors: Pick<Accent, 'light' | 'gradient'>;
}): WidgetData {
  const start = startOfWeek(today);
  const thisWeek = log.filter((e) => e.started_at >= start && e.started_at < addDays(start, 7));
  const trained = new Set(thisWeek.map((e) => startOfDay(e.started_at)));
  const current = active && nextSet(active.exercises, unit);

  return {
    day: today,
    upNext: active
      ? {
          label: 'In Progress',
          name: current?.name ?? active.name,
          exercises: null,
          reason: current?.detail ?? null,
          action: 'Resume',
          url: 'dailygoals://workout',
        }
      : {
          label: !next ? '' : next.daysAway == null ? 'Up Next' : plannedDay(next.daysAway, today),
          name: next?.template?.name ?? next?.plan?.name ?? 'Empty Workout',
          exercises: namesWithoutEquipment(next?.template?.exercise_names ?? next?.plan?.exercise_names),
          reason: next?.reason ?? null,
          action: 'Start',
          url: next?.plan
            ? 'dailygoals://start?planned=1'
            : next
              ? `dailygoals://start?template=${encodeURIComponent(next.template.id)}`
              : 'dailygoals://start',
        },
    week: {
      start,
      days: Array.from({ length: 7 }, (_, i) => trained.has(addDays(start, i))),
      count: thisWeek.length,
      streak: weekStreak(log, today),
      stepGoal,
      ...(steps !== undefined && {
        steps: steps && Array.from({ length: 7 }, (_, i) => steps.find((s) => s.day === addDays(start, i))?.value ?? 0),
      }),
    },
    colors: { fill: colors.light, ...colors.gradient },
  };
}
