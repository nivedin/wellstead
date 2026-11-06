import type { Accent } from '@/constants/accents';

import { addDays, startOfDay, startOfWeek } from './days';
import { plannedDay } from './next-template';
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
  week: { start: number; days: boolean[]; count: number; streak: number };
  colors: { fill: string; base: string; left: string; right: string; low: string };
};

type Next = {
  template: { id: string; name: string; exercise_names: string | null };
  reason?: string;
  daysAway?: number;
} | null;

export function widgetData({
  next,
  active,
  log,
  today,
  colors,
}: {
  next: Next;
  active: { name: string } | null;
  log: TrainingEntry[];
  today: number;
  colors: Pick<Accent, 'light' | 'gradient'>;
}): WidgetData {
  const start = startOfWeek(today);
  const thisWeek = log.filter((e) => e.started_at >= start && e.started_at < addDays(start, 7));
  const trained = new Set(thisWeek.map((e) => startOfDay(e.started_at)));

  return {
    day: today,
    upNext: active
      ? {
          label: 'In Progress',
          name: active.name,
          exercises: null,
          reason: null,
          action: 'Resume',
          url: 'dailygoals://workout',
        }
      : {
          label: !next ? '' : next.daysAway == null ? 'Up Next' : plannedDay(next.daysAway, today),
          name: next?.template.name ?? 'Empty Workout',
          exercises: next?.template.exercise_names ?? null,
          reason: next?.reason ?? null,
          action: 'Start',
          url: next ? `dailygoals://start?template=${encodeURIComponent(next.template.id)}` : 'dailygoals://start',
        },
    week: {
      start,
      days: Array.from({ length: 7 }, (_, i) => trained.has(addDays(start, i))),
      count: thisWeek.length,
      streak: weekStreak(log, today),
    },
    colors: { fill: colors.light, ...colors.gradient },
  };
}
