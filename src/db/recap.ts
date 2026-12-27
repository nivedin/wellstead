import { addDays } from '../lib/days';
import { setScore } from '../lib/progress';
import { workMeasure, type Work, type WorkMeasure } from '../lib/set-change';

import { getSessionsByExercise } from './recommend';
import { scoreSql } from './score';
import { getStreak } from './streak';
import type { Db, ExerciseKind, SetValues, Unit } from './types';
import { listRecordsSince, type FinishRecord } from './workouts';

/** Workouts in the finish screen's trend, the one just done among them. */
const TREND = 8;

export type WorkoutRecap = {
  measure: WorkMeasure;
  /** What the last of these workouts came to, oldest first, this one last. */
  trend: { id: string; at: number; value: number }[];
  /** Each exercise's best set the time before, in any workout; null for one never done before. */
  before: Record<string, SetValues | null>;
};

/** How a finished workout compares: with the last ones from its template, or of its name, and each exercise's last time. */
export async function getWorkoutRecap(db: Db, id: string): Promise<WorkoutRecap> {
  const rows = await db.getAllAsync<Work & { id: string; at: number }>(
    `SELECT w.id, w.started_at AS at,
       SUM(MAX(COALESCE(ws.weight_kg, 0), 0) * COALESCE(ws.reps, 0)) AS volume,
       SUM(COALESCE(ws.reps, 0)) AS reps, SUM(COALESCE(ws.seconds, 0)) AS seconds
     FROM workout w
     JOIN workout this ON this.id = ?1
     JOIN workout_exercise we ON we.workout_id = w.id AND we.deleted_at IS NULL
     JOIN workout_set ws ON ws.workout_exercise_id = we.id
       AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL AND ws.tag != 'warmup'
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL
       AND (w.started_at, w.rowid) <= (this.started_at, this.rowid)
       AND (w.id = this.id OR CASE WHEN this.template_id IS NULL THEN w.template_id IS NULL AND w.name = this.name
            ELSE w.template_id = this.template_id END)
     GROUP BY w.id
     ORDER BY w.started_at DESC, w.rowid DESC
     LIMIT ${TREND}`,
    id,
  );
  // Without a set that counts, this workout isn't among them.
  const mine = rows.find((row) => row.id === id);
  const measure = workMeasure(mine ?? { volume: 0, reps: 0, seconds: 0 });
  const trend = mine
    ? rows
        .map((row) => ({ id: row.id, at: row.at, value: row[measure] }))
        .filter((row) => row.value > 0)
        .reverse()
    : [];

  const exercises = await db.getAllAsync<{ id: string; kind: ExerciseKind }>(
    `SELECT DISTINCT e.id, e.kind FROM workout_exercise we JOIN exercise e ON e.id = we.exercise_id
     WHERE we.workout_id = ? AND we.deleted_at IS NULL`,
    id,
  );
  const sessions = await getSessionsByExercise(
    db,
    exercises.map((e) => e.id),
    id,
  );
  const before: WorkoutRecap['before'] = {};
  for (const exercise of exercises) {
    before[exercise.id] = null;
    // The last time a set of it counted: warm-ups alone, or a set left empty, isn't a time to compare with.
    for (const session of sessions.get(exercise.id) ?? []) {
      const [best] = session.sets
        .filter((set) => setScore(set, exercise.kind) > 0)
        .sort((a, b) => setScore(b, exercise.kind) - setScore(a, exercise.kind));
      if (!best) continue;
      before[exercise.id] = { weight_kg: best.weight_kg, reps: best.reps, seconds: best.seconds };
      break;
    }
  }
  return { measure, trend, before };
}

type WeekTotals = { workouts: number; seconds: number; bests: number };

export type WeekRecap = WeekTotals & {
  /** The workouts the plan had. */
  target: number;
  /** The streak at the week's end. */
  streak: number;
  /** The week's new bests, one an exercise, with the best it beat from before the week. Latest first. */
  records: FinishRecord[];
  /** The week before, to compare with; null when nothing was trained in it. */
  before: WeekTotals | null;
};

/** What the week beginning `weekStart` came to, as of `now` while it's still under way. */
export async function getWeekRecap(db: Db, weekStart: number, now: number): Promise<WeekRecap> {
  const weekEnd = addDays(weekStart, 7);
  const totals = async (from: number, to: number) =>
    (await db.getFirstAsync<{ workouts: number; seconds: number }>(
      `SELECT COUNT(*) AS workouts, COALESCE(SUM(ended_at - started_at), 0) / 1000 AS seconds FROM workout
       WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at < ?`,
      from,
      to,
    ))!;
  const lastStart = addDays(weekStart, -7);
  const [mine, last] = [await totals(weekStart, weekEnd), await totals(lastStart, weekStart)];

  const all = (await listRecordsSince(db, lastStart)).filter((record) => record.at < weekEnd);
  const oncePerExercise = (records: typeof all) => {
    // Latest first: the first of an exercise is its best, and the last beat what stood before the week.
    const byExercise = new Map<string, FinishRecord>();
    for (const { at: _, ...record } of records) {
      const seen = byExercise.get(record.exercise_id);
      byExercise.set(record.exercise_id, seen ? { ...seen, before: record.before } : record);
    }
    return [...byExercise.values()];
  };
  const records = oncePerExercise(all.filter((record) => record.at >= weekStart));

  const { weeks, target } = await getStreak(db, Math.min(weekEnd - 1, now));
  return {
    ...mine,
    bests: records.length,
    target,
    streak: weeks,
    records,
    before:
      last.workouts > 0
        ? { ...last, bests: oncePerExercise(all.filter((record) => record.at < weekStart)).length }
        : null,
  };
}

export type LastBest = { exercise_id: string; set: SetValues; kind: ExerciseKind; unit: Unit | null; at: number };

/** When each exercise's best set before `until` was first done. */
export async function getLastBests(db: Db, exerciseIds: string[], until: number): Promise<LastBest[]> {
  const bests: LastBest[] = [];
  for (const exercise_id of exerciseIds) {
    const row = await db.getFirstAsync<SetValues & { kind: ExerciseKind; unit: Unit | null; at: number }>(
      `SELECT ws.weight_kg, ws.reps, ws.seconds, e.kind, e.unit, w.started_at AS at
       FROM workout_set ws
       JOIN workout_exercise we ON we.id = ws.workout_exercise_id AND we.deleted_at IS NULL
       JOIN workout w ON w.id = we.workout_id AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
       JOIN exercise e ON e.id = we.exercise_id
       WHERE we.exercise_id = ? AND w.started_at < ? AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL
         AND ${scoreSql} > 0
       ORDER BY ${scoreSql} DESC, w.started_at LIMIT 1`,
      exercise_id,
      until,
    );
    if (!row) continue;
    const { kind, unit, at, ...set } = row;
    bests.push({ exercise_id, set, kind, unit, at });
  }
  return bests;
}
