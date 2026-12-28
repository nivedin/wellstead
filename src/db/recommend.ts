import { addDays, startOfDay } from '../lib/days';
import type { PastSession, PastSet, Target } from '../lib/progression';
import {
  pickUpNext,
  recommendExercises,
  type ExerciseWork,
  type LoggedExercise,
  type TemplateWork,
} from '../lib/recommend';
import { exerciseLibrary } from './exercise-library';
import { getSchedule } from './schedule';
import { getSettings } from './settings';
import { lastDoneByTemplate, listTemplates } from './templates';
import type { Db, Exercise } from './types';

/** Up Next for code outside a screen, which has `useUpNext`. */
export async function getUpNext(db: Db, now: number) {
  return pickUpNext({
    templates: await listTemplates(db),
    schedule: await getSchedule(db),
    lastDone: await lastDoneByTemplate(db),
    log: await getMuscleLog(db, addDays(startOfDay(now), -28)),
    work: await getTemplateWork(db),
    goal: (await getSettings(db)).training_goal,
    now,
  });
}

/**
 * What the exercise picker suggests, best first, for a workout or template that holds `exerciseIds`,
 * or in place of `replacing`. Draws on the last twelve weeks.
 */
export async function getRecommendedExercises(
  db: Db,
  exerciseIds: string[],
  replacing: string | null,
  now: number,
): Promise<Exercise[]> {
  const exercises = await db.getAllAsync<Exercise>('SELECT * FROM exercise WHERE deleted_at IS NULL');
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const ids = recommendExercises({
    workout: exerciseIds.flatMap((id) => byId.get(id) ?? []),
    replacing: replacing ? byId.get(replacing) : undefined,
    log: await getMuscleLog(db, addDays(startOfDay(now), -84)),
    library: exerciseLibrary.flatMap((e) => byId.get(e.id) ?? []),
    goal: (await getSettings(db)).training_goal,
    now,
  });
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** Each exercise in the finished workouts started since `since`, with its working sets. */
export async function getMuscleLog(db: Db, since: number): Promise<LoggedExercise[]> {
  return db.getAllAsync<LoggedExercise>(
    `SELECT e.id AS exercise_id, w.started_at AS at, e.name, e.muscle,
       COUNT(ws.id) AS sets,
       COALESCE(SUM(ws.tag = 'failure' OR ws.rpe >= 9.5), 0) AS hard_sets,
       e.deleted_at IS NOT NULL AS gone
     FROM workout w
     JOIN workout_exercise we ON we.workout_id = w.id AND we.deleted_at IS NULL
     JOIN exercise e ON e.id = we.exercise_id
     JOIN workout_set ws ON ws.workout_exercise_id = we.id
       AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL AND ws.tag != 'warmup'
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND w.started_at >= ?
     GROUP BY we.id
     ORDER BY w.started_at DESC`,
    since,
  );
}

/** Each exercise in a workout, with its working sets. */
export async function getWorkoutWork(db: Db, workoutId: string): Promise<ExerciseWork[]> {
  return db.getAllAsync<ExerciseWork>(
    `SELECT e.name, e.muscle, COUNT(ws.id) AS sets
     FROM workout_exercise we
     JOIN exercise e ON e.id = we.exercise_id
     JOIN workout_set ws ON ws.workout_exercise_id = we.id
       AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL AND ws.tag != 'warmup'
     WHERE we.workout_id = ? AND we.deleted_at IS NULL
     GROUP BY we.id`,
    workoutId,
  );
}

/** Each exercise in every template, with its working sets. */
export async function getTemplateWork(db: Db): Promise<TemplateWork[]> {
  return db.getAllAsync<TemplateWork>(
    `SELECT te.template_id, e.name, e.muscle, COUNT(ts.id) AS sets
     FROM template t
     JOIN template_exercise te ON te.template_id = t.id AND te.deleted_at IS NULL
     JOIN exercise e ON e.id = te.exercise_id
     JOIN template_set ts ON ts.template_exercise_id = te.id
       AND ts.deleted_at IS NULL AND ts.tag != 'warmup'
     WHERE t.deleted_at IS NULL
     GROUP BY te.id`,
  );
}

/** The last three finished workouts with this exercise before `workoutId`, newest first. Done twice in one, it's one session. */
export async function getExerciseSessions(
  db: Db,
  exerciseId: string,
  workoutId: string | null,
): Promise<PastSession[]> {
  const sessions = await db.getAllAsync<{ id: string; at: number }>(
    `SELECT w.id, w.started_at AS at
     FROM workout_exercise we JOIN workout w ON w.id = we.workout_id
     WHERE we.exercise_id = ?1 AND we.deleted_at IS NULL
       AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
       AND (?2 IS NULL OR (w.started_at, w.rowid) < (SELECT started_at, rowid FROM workout WHERE id = ?2))
     GROUP BY w.id
     ORDER BY w.started_at DESC, w.rowid DESC
     LIMIT 3`,
    exerciseId,
    workoutId,
  );
  return Promise.all(
    sessions.map(async ({ id, at }) => ({
      at,
      sets: await db.getAllAsync<PastSet>(
        `SELECT ws.weight_kg, ws.reps, ws.seconds, ws.rpe, ws.tag
         FROM workout_exercise we JOIN workout_set ws ON ws.workout_exercise_id = we.id
         WHERE we.workout_id = ? AND we.exercise_id = ? AND we.deleted_at IS NULL
           AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL
         ORDER BY we.position, ws.position`,
        id,
        exerciseId,
      ),
    })),
  );
}

/** Each exercise's last three finished sessions before `workoutId`, newest first, by exercise. */
export async function getSessionsByExercise(
  db: Db,
  exerciseIds: string[],
  workoutId: string | null,
): Promise<Map<string, PastSession[]>> {
  const ids = [...new Set(exerciseIds)];
  return new Map(await Promise.all(ids.map(async (id) => [id, await getExerciseSessions(db, id, workoutId)] as const)));
}

/** An exercise of the workout Today puts forward, with its working sets. */
export type PlannedExercise = Pick<Exercise, 'id' | 'name' | 'muscle' | 'kind' | 'equipment' | 'unit'> & {
  sets: number;
};

/** A template's exercises in order, each with its working sets. */
export async function getTemplateExercises(db: Db, templateId: string): Promise<PlannedExercise[]> {
  return db.getAllAsync<PlannedExercise>(
    `SELECT e.id, e.name, e.muscle, e.kind, e.equipment, e.unit, COUNT(ts.id) AS sets
     FROM template_exercise te
     JOIN exercise e ON e.id = te.exercise_id
     LEFT JOIN template_set ts ON ts.template_exercise_id = te.id AND ts.deleted_at IS NULL AND ts.tag != 'warmup'
     WHERE te.template_id = ? AND te.deleted_at IS NULL
     GROUP BY te.id
     ORDER BY te.position`,
    templateId,
  );
}

/** The exercises with these ids, in the order given: a planned workout's, with no sets, as those come from last time once it starts. */
export async function getExercisesInOrder(db: Db, ids: string[]): Promise<PlannedExercise[]> {
  if (ids.length === 0) return [];
  const rows = await db.getAllAsync<PlannedExercise>(
    `SELECT id, name, muscle, kind, equipment, unit, 0 AS sets FROM exercise WHERE id IN (${ids.map(() => '?').join(', ')})`,
    ...ids,
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** Writes a suggested target to sets in one go. */
export async function fillSets(db: Db, ids: string[], target: Target): Promise<void> {
  await db.runAsync(
    `UPDATE workout_set SET weight_kg = ?, reps = ?, seconds = ?, updated_at = ?
     WHERE id IN (${ids.map(() => '?').join(', ')})`,
    target.weight_kg,
    target.reps,
    target.seconds,
    Date.now(),
    ...ids,
  );
}
