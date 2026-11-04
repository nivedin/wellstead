import { newId } from './id';
import { patchRow } from './patch';
import type { Db, Equipment, Exercise, ExerciseKind, Muscle, WorkoutSet } from './types';

export type ExerciseFilter = {
  search?: string;
  muscle?: Muscle | null;
  equipment?: Equipment | null;
};

export async function listExercises(db: Db, filter: ExerciseFilter = {}): Promise<Exercise[]> {
  return db.getAllAsync<Exercise>(
    `SELECT * FROM exercise
     WHERE deleted_at IS NULL
       AND (?1 IS NULL OR name LIKE '%' || ?1 || '%')
       AND (?2 IS NULL OR muscle = ?2)
       AND (?3 IS NULL OR equipment = ?3)
     ORDER BY name COLLATE NOCASE`,
    filter.search?.trim() || null,
    filter.muscle ?? null,
    filter.equipment ?? null,
  );
}

/** Exercises from finished workouts, the last logged first. */
export async function listRecentExercises(db: Db, limit = 8): Promise<Exercise[]> {
  return db.getAllAsync<Exercise>(
    `SELECT e.* FROM exercise e
     JOIN workout_exercise we ON we.exercise_id = e.id
     JOIN workout w ON w.id = we.workout_id
     WHERE e.deleted_at IS NULL AND we.deleted_at IS NULL
       AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL
     GROUP BY e.id
     ORDER BY MAX(w.ended_at) DESC, MAX(w.rowid) DESC
     LIMIT ?`,
    limit,
  );
}

export async function getExercise(db: Db, id: string): Promise<Exercise | null> {
  return db.getFirstAsync<Exercise>('SELECT * FROM exercise WHERE id = ?', id);
}

/** Case-insensitive exact match, so a custom exercise can't duplicate an existing name. */
export async function findExerciseByName(db: Db, name: string): Promise<Exercise | null> {
  return db.getFirstAsync<Exercise>(
    'SELECT * FROM exercise WHERE deleted_at IS NULL AND name = ? COLLATE NOCASE',
    name.trim(),
  );
}

export async function createExercise(
  db: Db,
  values: { name: string; kind: ExerciseKind; equipment: Equipment; muscle: Muscle },
): Promise<string> {
  const id = newId();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO exercise (id, name, kind, equipment, muscle, is_custom, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    id,
    values.name.trim(),
    values.kind,
    values.equipment,
    values.muscle,
    now,
    now,
  );
  return id;
}

export async function updateExercise(
  db: Db,
  id: string,
  patch: Partial<Pick<Exercise, 'name' | 'kind' | 'equipment' | 'muscle' | 'rest_seconds'>>,
): Promise<void> {
  await patchRow(db, 'exercise', id, { ...patch, name: patch.name?.trim() || undefined });
}

export async function deleteExercise(db: Db, id: string): Promise<void> {
  await db.runAsync(
    'UPDATE exercise SET deleted_at = ?, updated_at = ? WHERE id = ? AND is_custom = 1',
    Date.now(),
    Date.now(),
    id,
  );
}

export type ExerciseSession = {
  workout_id: string;
  workout_name: string;
  ended_at: number;
  sets: WorkoutSet[];
};

export async function getExerciseHistory(db: Db, exerciseId: string): Promise<ExerciseSession[]> {
  const rows = await db.getAllAsync<WorkoutSet & { workout_id: string; workout_name: string; ended_at: number }>(
    `SELECT ws.*, w.id AS workout_id, w.name AS workout_name, w.ended_at
     FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     WHERE we.exercise_id = ?
       AND w.ended_at IS NOT NULL
       AND w.deleted_at IS NULL AND we.deleted_at IS NULL AND ws.deleted_at IS NULL
     ORDER BY w.ended_at DESC, we.position, ws.position`,
    exerciseId,
  );
  const sessions: ExerciseSession[] = [];
  for (const { workout_id, workout_name, ended_at, ...set } of rows) {
    let session = sessions.at(-1);
    if (session?.workout_id !== workout_id) {
      session = { workout_id, workout_name, ended_at, sets: [] };
      sessions.push(session);
    }
    session.sets.push(set);
  }
  return sessions;
}

/** Every set of the exercise from finished workouts that started before `workoutId`. */
export async function getEarlierSets(db: Db, exerciseId: string, workoutId: string): Promise<WorkoutSet[]> {
  return db.getAllAsync<WorkoutSet>(
    `SELECT ws.* FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     WHERE we.exercise_id = ?1
       AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND we.deleted_at IS NULL AND ws.deleted_at IS NULL
       AND w.id != ?2
       AND (w.started_at, w.rowid) < (SELECT started_at, rowid FROM workout WHERE id = ?2)`,
    exerciseId,
    workoutId,
  );
}
