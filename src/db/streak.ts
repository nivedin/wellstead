import { startOfDay, startOfWeek, addDays } from '../lib/days';
import { streakOf, streakWeeks, weekTarget, type PlanSpan, type Streak } from '../lib/streak';

import type { Db } from './types';

/** What the streak is read from, for `useQuery`. */
export const streakTables = ['workout', 'workout_exercise', 'workout_set', 'schedule', 'template'] as const;

/** A finished workout with a set done. One opened and closed again isn't training. */
const trained = `w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND EXISTS (
  SELECT 1 FROM workout_exercise we JOIN workout_set ws ON ws.workout_exercise_id = we.id
  WHERE we.workout_id = w.id AND we.deleted_at IS NULL AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL)`;

/**
 * Every stretch a weekday has been planned for. Replacing or clearing a day deletes its row softly,
 * so the rows are the plan's history. A template deleted ends the days it was planned on.
 */
async function planSpans(db: Db): Promise<PlanSpan[]> {
  const rows = await db.getAllAsync<{ weekday: number; from_at: number; to_at: number | null; gone_at: number | null }>(
    `SELECT s.weekday, s.created_at AS from_at, s.deleted_at AS to_at, t.deleted_at AS gone_at
     FROM schedule s JOIN template t ON t.id = s.template_id`,
  );
  return rows.map(({ weekday, from_at, to_at, gone_at }) => ({
    weekday,
    from: from_at,
    to: to_at === null || gone_at === null ? (to_at ?? gone_at) : Math.min(to_at, gone_at),
  }));
}

/** Weeks in a row with the plan's workouts done, on whichever days. */
export async function getStreak(db: Db, now: number): Promise<Streak> {
  const workouts = await db.getAllAsync<{ started_at: number }>(
    `SELECT w.started_at FROM workout w WHERE ${trained} ORDER BY w.started_at`,
  );
  return streakOf(streakWeeks(workouts.map((w) => w.started_at), await planSpans(db), now));
}

/** The last moment of the workout's own week, or `now` while that week is under way: one begun on Sunday can end on Monday. */
async function withinWeek(db: Db, workoutId: string, now: number): Promise<number> {
  const workout = await db.getFirstAsync<{ started_at: number }>('SELECT started_at FROM workout WHERE id = ?', workoutId);
  if (!workout) return now;
  return Math.min(now, addDays(startOfWeek(startOfDay(workout.started_at)), 7) - 1);
}

/** The streak as the workout left it, in its own week. */
export async function getStreakAfter(db: Db, workoutId: string, now: number): Promise<Streak> {
  return getStreak(db, await withinWeek(db, workoutId, now));
}

/** Whether the workout is the one that finished its week. Another after it doesn't finish it again. */
export async function finishedWeek(db: Db, workoutId: string, now: number): Promise<boolean> {
  const at = await withinWeek(db, workoutId, now);
  const start = startOfWeek(startOfDay(at));
  const workouts = await db.getAllAsync<{ id: string }>(
    `SELECT w.id FROM workout w WHERE ${trained} AND w.started_at >= ? AND w.started_at < ?
     ORDER BY w.ended_at, w.rowid`,
    start,
    addDays(start, 7),
  );
  return workouts[weekTarget(start, await planSpans(db), at) - 1]?.id === workoutId;
}

/** The week's finished workouts, oldest first. */
export async function getWeekWorkouts(db: Db, weekStart: number) {
  return db.getAllAsync<{ at: number; name: string; template_id: string | null }>(
    `SELECT w.started_at AS at, w.name, w.template_id FROM workout w
     WHERE ${trained} AND w.started_at >= ? AND w.started_at < ? ORDER BY w.started_at`,
    weekStart,
    addDays(weekStart, 7),
  );
}

export type DayWorkout = { id: string; name: string };

/** The week's seven days, Monday first, each with the last workout begun on it, or null. */
export async function getWeekDays(db: Db, weekStart: number): Promise<(DayWorkout | null)[]> {
  const rows = await db.getAllAsync<DayWorkout & { at: number }>(
    `SELECT w.id, w.name, w.started_at AS at FROM workout w
     WHERE ${trained} AND w.started_at >= ? AND w.started_at < ? ORDER BY w.started_at`,
    weekStart,
    addDays(weekStart, 7),
  );
  return Array.from({ length: 7 }, (_, day) => {
    const row = rows.findLast((r) => r.at >= addDays(weekStart, day) && r.at < addDays(weekStart, day + 1));
    return row ? { id: row.id, name: row.name } : null;
  });
}
