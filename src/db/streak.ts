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

/** Whether the workout is the one that finished the week `now` is in. Another after it doesn't finish it again. */
export async function finishedWeek(db: Db, workoutId: string, now: number): Promise<boolean> {
  const start = startOfWeek(startOfDay(now));
  const workouts = await db.getAllAsync<{ id: string }>(
    `SELECT w.id FROM workout w WHERE ${trained} AND w.started_at >= ? AND w.started_at < ?
     ORDER BY w.ended_at, w.rowid`,
    start,
    addDays(start, 7),
  );
  const target = weekTarget(start, await planSpans(db), now);
  return workouts[target - 1]?.id === workoutId;
}
