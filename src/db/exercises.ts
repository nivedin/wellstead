import { folded } from './exercise-library';
import { newId } from './id';
import { ownerOf } from './owner';
import { patchRow } from './patch';
import { scoreSql } from './score';
import { transaction } from './transaction';
import type { Db, Equipment, Exercise, ExerciseKind, Muscle, SetValues, WorkoutSet } from './types';

export type ExerciseFilter = {
  search?: string;
  muscle?: Muscle | null;
  equipment?: Equipment | null;
};

/** Without the hyphens and brackets people leave out of a search, or accents: "Pull-Up (Assisted)" → "pullup assisted". */
const plain = (text: string) => folded(text).replace(/[-()[\]]/g, '');
/** Each exercise's name so, worked out once: a search asks for all of them at every letter. */
const plainNames = new Map<string, string>();
function plainName(name: string): string {
  let found = plainNames.get(name);
  if (found === undefined) plainNames.set(name, (found = plain(name)));
  return found;
}

/**
 * Exercises by name. A search matches when the name holds each of its words, in any order, so
 * "dumbbell bench" finds Bench Press (Dumbbell) and "pullup" finds Pull-Up.
 */
export async function listExercises(db: Db, filter: ExerciseFilter = {}): Promise<Exercise[]> {
  const words = plain(filter.search ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const all = await db.getAllAsync<Exercise>(
    `SELECT * FROM exercise
     WHERE deleted_at IS NULL
       AND (? IS NULL OR muscle = ?)
       AND (? IS NULL OR equipment = ?)
     ORDER BY name COLLATE NOCASE`,
    filter.muscle ?? null,
    filter.muscle ?? null,
    filter.equipment ?? null,
    filter.equipment ?? null,
  );
  return words.length === 0 ? all : all.filter((e) => words.every((word) => plainName(e.name).includes(word)));
}

/** Every exercise by id, those deleted too: a template keeps one it had. */
export async function exercisesById(db: Db): Promise<Map<string, Exercise>> {
  const all = await db.getAllAsync<Exercise>('SELECT * FROM exercise');
  return new Map(all.map((e) => [e.id, e]));
}

/**
 * The exercise a name said aloud means: one whose name holds each word, "curls" read as "curl" when nothing has
 * it. Where several do, the name said exactly, then the one logged most, then the shortest name.
 */
export async function findSpokenExercise(db: Db, name: string): Promise<Exercise | null> {
  const words = plain(name).split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const singular = words.map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
  for (const search of [words, singular]) {
    const found = await listExercises(db, { search: search.join(' ') });
    if (found.length === 0) continue;
    const logged = new Map(
      (
        await db.getAllAsync<{ exercise_id: string; n: number }>(
          'SELECT exercise_id, COUNT(*) AS n FROM workout_exercise WHERE deleted_at IS NULL GROUP BY exercise_id',
        )
      ).map((row) => [row.exercise_id, row.n]),
    );
    const exact = (e: Exercise) => (plain(e.name).replace(/\s+/g, ' ') === search.join(' ') ? 1 : 0);
    return found.sort(
      (a, b) => exact(b) - exact(a) || (logged.get(b.id) ?? 0) - (logged.get(a.id) ?? 0) || a.name.length - b.name.length,
    )[0];
  }
  return null;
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

/** The same name but for case and accents, so a custom exercise can't duplicate an existing one. */
export async function findExerciseByName(db: Db, name: string): Promise<Exercise | null> {
  const same = folded(name.trim());
  const all = await db.getAllAsync<Pick<Exercise, 'id' | 'name'>>('SELECT id, name FROM exercise WHERE deleted_at IS NULL');
  const found = all.find((e) => folded(e.name.trim()) === same);
  return found ? getExercise(db, found.id) : null;
}

/** One made on a client's page is the trainer's too, and so every other client's. */
export async function createExercise(
  db: Db,
  values: { name: string; kind: ExerciseKind; equipment: Equipment; muscle: Muscle },
): Promise<string> {
  const id = newId();
  const now = Date.now();
  for (const each of new Set([db, ownerOf(db)])) {
    await each.runAsync(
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
  }
  return id;
}

export async function updateExercise(
  db: Db,
  id: string,
  patch: Partial<Pick<Exercise, 'name' | 'kind' | 'equipment' | 'muscle' | 'rest_seconds' | 'unit'>>,
): Promise<void> {
  const { rest_seconds, unit, ...what } = { ...patch, name: patch.name?.trim() || undefined };
  await patchRow(db, 'exercise', id, { ...what, rest_seconds, unit });
  // What it is changes for the trainer too. How a client rests from it, and the unit they see it in, is theirs.
  if (ownerOf(db) !== db) await patchRow(ownerOf(db), 'exercise', id, what);
}

export async function deleteExercise(db: Db, id: string): Promise<void> {
  await db.runAsync(
    'UPDATE exercise SET deleted_at = ?, updated_at = ? WHERE id = ? AND is_custom = 1',
    Date.now(),
    Date.now(),
    id,
  );
}

/**
 * Folds a custom exercise into `intoId`: every workout and template that used it uses that one
 * instead, and it is deleted. Never a built-in, and never into itself or one that's gone.
 */
export async function mergeExercise(db: Db, id: string, intoId: string): Promise<void> {
  if (id === intoId) return;
  const now = Date.now();
  await transaction(db, async () => {
    const pair = await db.getFirstAsync(
      `SELECT 1 FROM exercise a JOIN exercise b ON b.id = ? AND b.deleted_at IS NULL
       WHERE a.id = ? AND a.is_custom = 1`,
      intoId,
      id,
    );
    if (!pair) return;
    // Deleted rows too: one that comes back, on this phone or another, mustn't bring the exercise with it.
    for (const table of ['workout_exercise', 'template_exercise']) {
      await db.runAsync(`UPDATE ${table} SET exercise_id = ?, updated_at = ? WHERE exercise_id = ?`, intoId, now, id);
    }
    await db.runAsync('UPDATE exercise SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
  });
}

export type ExerciseSession = {
  workout_id: string;
  workout_name: string;
  ended_at: number;
  sets: WorkoutSet[];
};

/** Each finished workout that included the exercise, newest first, with the sets done in it. */
export async function getExerciseHistory(db: Db, exerciseId: string): Promise<ExerciseSession[]> {
  const rows = await db.getAllAsync<WorkoutSet & { workout_id: string; workout_name: string; ended_at: number }>(
    `SELECT ws.*, w.id AS workout_id, w.name AS workout_name, w.ended_at
     FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     WHERE we.exercise_id = ?
       AND w.ended_at IS NOT NULL
       AND w.deleted_at IS NULL AND we.deleted_at IS NULL
       AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL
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

/**
 * The best set of the exercise in finished workouts that started before `workoutId`, as `getEarlierBest`
 * ranks it, with its score: the earliest of equals. Null when it was never done before.
 */
export async function getEarlierBestSet(
  db: Db,
  exerciseId: string,
  workoutId: string,
): Promise<(SetValues & { score: number }) | null> {
  return db.getFirstAsync<SetValues & { score: number }>(
    `SELECT ws.weight_kg, ws.reps, ws.seconds, ${scoreSql} AS score FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     JOIN exercise e ON e.id = we.exercise_id
     WHERE we.exercise_id = ?1
       AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND we.deleted_at IS NULL
       AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL
       AND w.id != ?2
       AND (w.started_at, w.rowid) < (SELECT started_at, rowid FROM workout WHERE id = ?2)
       AND ${scoreSql} > 0
     ORDER BY score DESC, w.started_at, ws.position
     LIMIT 1`,
    exerciseId,
    workoutId,
  );
}

/**
 * The best set of the exercise, by `setScore`, in finished workouts that started before
 * `workoutId`. Null when it was never done before.
 */
export async function getEarlierBest(db: Db, exerciseId: string, workoutId: string): Promise<number | null> {
  const row = await db.getFirstAsync<{ best: number | null }>(
    `SELECT MAX(${scoreSql}) AS best FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     JOIN exercise e ON e.id = we.exercise_id
     WHERE we.exercise_id = ?1
       AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND we.deleted_at IS NULL
       AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL
       AND w.id != ?2
       AND (w.started_at, w.rowid) < (SELECT started_at, rowid FROM workout WHERE id = ?2)`,
    exerciseId,
    workoutId,
  );
  return row?.best ?? null;
}
