import { addDays, startOfWeek } from '../lib/days';
import { recordSetId, setScore } from '../lib/progress';
import type { PlannedWorkout } from '../lib/recommend';
import type { TrainingEntry } from '../lib/training';
import { getEarlierBestSet } from './exercises';
import { newId } from './id';
import { patchRow, restoreRow } from './patch';
import { scoreSql } from './score';
import { transaction } from './transaction';
import type {
  Db,
  Exercise,
  ExerciseKind,
  Muscle,
  SetTag,
  SetValues,
  TemplateExercise,
  TemplateSet,
  Unit,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from './types';

export type WorkoutDetail = Workout & {
  exercises: (WorkoutExercise & { exercise: Exercise; sets: WorkoutSet[] })[];
};

export type WorkoutSummary = Workout & {
  /** Each entry with sets, in order. */
  exercises: { name: string; muscle: Muscle; set_count: number }[];
  set_count: number;
  volume_kg: number;
  /** Exercises whose best set beat every earlier workout. */
  record_count: number;
};

const live = 'deleted_at IS NULL';
/** A set `ws` that counts: a finished workout holds no others, but one being edited can for a moment. */
const done = 'ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL';

export async function getActiveWorkout(db: Db): Promise<Workout | null> {
  return db.getFirstAsync<Workout>(
    `SELECT * FROM workout WHERE ended_at IS NULL AND ${live} ORDER BY started_at DESC LIMIT 1`,
  );
}

/** How many sets a workout has, and how many of them are done, as `setProgress` counts them. */
export async function getSetsDone(db: Db, workoutId: string): Promise<{ total: number; done: number }> {
  const row = await db.getFirstAsync<{ total: number; done: number }>(
    `SELECT COUNT(*) AS total, COUNT(ws.completed_at) AS done
     FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     WHERE we.workout_id = ? AND we.deleted_at IS NULL AND ws.deleted_at IS NULL`,
    workoutId,
  );
  return row!;
}

/** The share of them that are done, 0 before it has any. */
export async function getShareDone(db: Db, workoutId: string): Promise<number> {
  const { total, done } = await getSetsDone(db, workoutId);
  return total > 0 ? done / total : 0;
}

function defaultName(date: Date): string {
  const hour = date.getHours();
  if (hour < 5) return 'Night Workout';
  if (hour < 12) return 'Morning Workout';
  if (hour < 17) return 'Afternoon Workout';
  if (hour < 21) return 'Evening Workout';
  return 'Night Workout';
}

/** What a new workout starts with: exercises in order, each with its sets. */
type Plan = {
  template_id: string | null;
  name: string;
  notes: string;
  exercises: {
    exercise_id: string;
    superset_id: string | null;
    rest_seconds: number | null;
    notes: string;
    sets: (SetValues & { tag: SetTag })[];
  }[];
};

/** Starts an empty workout, or one filled from a template. */
export async function startWorkout(db: Db, templateId: string | null = null): Promise<string> {
  const template = templateId
    ? await db.getFirstAsync<{ name: string; notes: string }>(
        `SELECT name, notes FROM template WHERE id = ? AND ${live}`,
        templateId,
      )
    : null;
  if (!template || !templateId) {
    return insertWorkout(db, { template_id: null, name: defaultName(new Date()), notes: '', exercises: [] });
  }
  const exercises = await db.getAllAsync<TemplateExercise>(
    `SELECT * FROM template_exercise WHERE template_id = ? AND ${live} ORDER BY position`,
    templateId,
  );
  return insertWorkout(db, {
    template_id: templateId,
    name: template.name,
    notes: template.notes,
    exercises: await Promise.all(
      exercises.map(async (te) => ({
        ...te,
        sets: lastTimeFirst(
          await db.getAllAsync<TemplateSet>(
            `SELECT * FROM template_set WHERE template_exercise_id = ? AND ${live} ORDER BY position`,
            te.id,
          ),
          await getPreviousSets(db, te.exercise_id, null),
        ),
      })),
    ),
  });
}

/** Starts a planned workout, each exercise with its sets from last time, none of them checked. */
export async function startPlannedWorkout(
  db: Db,
  { name, exercise_ids }: Pick<PlannedWorkout, 'name' | 'exercise_ids'>,
): Promise<string> {
  const exercises: Plan['exercises'] = [];
  for (const exercise_id of exercise_ids) {
    const sets = await getPreviousSets(db, exercise_id, null);
    if (sets.length > 0) exercises.push({ exercise_id, superset_id: null, rest_seconds: null, notes: '', sets });
  }
  return insertWorkout(db, { template_id: null, name, notes: '', exercises });
}

/** Whether the workout in progress has a set to do. */
export async function hasOpenSet(db: Db): Promise<boolean> {
  const row = await db.getFirstAsync(
    `SELECT 1 FROM workout w
     JOIN workout_exercise e ON e.workout_id = w.id AND e.deleted_at IS NULL
     JOIN workout_set s ON s.workout_exercise_id = e.id AND s.deleted_at IS NULL
     WHERE w.ended_at IS NULL AND w.deleted_at IS NULL AND s.completed_at IS NULL LIMIT 1`,
  );
  return row !== null;
}

/** Starts a workout from exercises as they were written, such as a gym board's: weights not written come from last time. */
export const startWritten = (db: Db, name: string, exercises: Plan['exercises']): Promise<string> =>
  insertWorkout(db, { template_id: null, name, notes: '', exercises });

/** Starts a new workout with a past one's exercises and sets, none of them checked. */
export async function copyWorkout(db: Db, workoutId: string): Promise<string | null> {
  const workout = await getWorkoutDetail(db, workoutId);
  if (!workout) return null;
  return insertWorkout(db, workout);
}

async function insertWorkout(db: Db, plan: Plan): Promise<string> {
  const id = newId();
  const now = Date.now();
  await transaction(db, async () => {
    // Checked in here, so two starts at once can't both find none.
    if (await getActiveWorkout(db)) throw new Error('A workout is already in progress');
    await db.runAsync(
      `INSERT INTO workout (id, template_id, name, notes, started_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      plan.template_id,
      plan.name,
      plan.notes,
      now,
      now,
      now,
    );
    // Supersets get fresh ids, so the new workout's groups are its own.
    const supersets = new Map<string, string>();
    for (const [position, e] of plan.exercises.entries()) {
      const weId = newId();
      if (e.superset_id && !supersets.has(e.superset_id)) supersets.set(e.superset_id, newId());
      await db.runAsync(
        `INSERT INTO workout_exercise (id, workout_id, exercise_id, position, superset_id, rest_seconds, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        weId,
        id,
        e.exercise_id,
        position,
        e.superset_id ? supersets.get(e.superset_id)! : null,
        e.rest_seconds,
        e.notes,
        now,
        now,
      );
      const sets = fillFromPrevious(e.sets, await getPreviousSets(db, e.exercise_id, null));
      for (const [setPosition, set] of sets.entries()) {
        await insertSet(db, weId, setPosition, set.tag, set, now);
      }
    }
  });
  return id;
}

/** `completedAt` is for a set added to a finished workout, which holds only done sets. */
async function insertSet(
  db: Db,
  workoutExerciseId: string,
  position: number,
  tag: SetTag,
  values: SetValues,
  now: number,
  completedAt: number | null = null,
): Promise<string> {
  const id = newId();
  await db.runAsync(
    `INSERT INTO workout_set (id, workout_exercise_id, position, tag, weight_kg, reps, seconds, completed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    workoutExerciseId,
    position,
    tag,
    values.weight_kg,
    values.reps,
    values.seconds,
    completedAt,
    now,
    now,
  );
  return id;
}

const empty: SetValues = { weight_kg: null, reps: null, seconds: null };

/** Adds each exercise with one set, started from last time. In a finished workout that set is already done. */
export async function addExercisesToWorkout(db: Db, workoutId: string, exerciseIds: string[]): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    const workout = await db.getFirstAsync<{ ended_at: number | null }>(
      'SELECT ended_at FROM workout WHERE id = ?',
      workoutId,
    );
    const last = await db.getFirstAsync<{ position: number | null }>(
      `SELECT MAX(position) AS position FROM workout_exercise WHERE workout_id = ? AND ${live}`,
      workoutId,
    );
    let position = (last?.position ?? -1) + 1;
    for (const exerciseId of exerciseIds) {
      const weId = newId();
      await db.runAsync(
        `INSERT INTO workout_exercise (id, workout_id, exercise_id, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        weId,
        workoutId,
        exerciseId,
        position++,
        now,
        now,
      );
      const [first] = fillFromPrevious([{ tag: 'normal', ...empty }], await getPreviousSets(db, exerciseId, workoutId));
      await insertSet(db, weId, 0, 'normal', first, now, workout?.ended_at ?? null);
    }
  });
}

export async function updateWorkoutExercise(
  db: Db,
  id: string,
  patch: Partial<Pick<WorkoutExercise, 'notes' | 'rest_seconds'>>,
): Promise<void> {
  await patchRow(db, 'workout_exercise', id, patch);
}

/**
 * Swaps the exercise an entry logs. Its sets and their tags stay, but nothing logged for the old
 * exercise carries over: values start from the new one's last time, as if it had just been added,
 * and checks, RPE and the entry's own rest time go. A finished workout's sets stay done.
 */
export async function replaceWorkoutExercise(db: Db, id: string, exerciseId: string): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    const entry = await db.getFirstAsync<{ workout_id: string; ended_at: number | null }>(
      `SELECT we.workout_id, w.ended_at FROM workout_exercise we JOIN workout w ON w.id = we.workout_id
       WHERE we.id = ?`,
      id,
    );
    if (!entry) return;
    const sets = await db.getAllAsync<WorkoutSet>(
      `SELECT * FROM workout_set WHERE workout_exercise_id = ? AND ${live} ORDER BY position`,
      id,
    );
    const values = fillFromPrevious(
      sets.map((set) => ({ tag: set.tag, ...empty })),
      await getPreviousSets(db, exerciseId, entry.workout_id),
    );
    await db.runAsync(
      'UPDATE workout_exercise SET exercise_id = ?, rest_seconds = NULL, updated_at = ? WHERE id = ?',
      exerciseId,
      now,
      id,
    );
    for (const [i, set] of sets.entries()) {
      await db.runAsync(
        `UPDATE workout_set SET weight_kg = ?, reps = ?, seconds = ?, rpe = NULL, completed_at = ?, updated_at = ?
         WHERE id = ?`,
        values[i].weight_kg,
        values[i].reps,
        values[i].seconds,
        entry.ended_at == null ? null : (set.completed_at ?? entry.ended_at),
        now,
        set.id,
      );
    }
  });
}

export async function removeWorkoutExercise(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    await db.runAsync(
      `UPDATE workout_set SET deleted_at = ?, updated_at = ? WHERE workout_exercise_id = ? AND ${live}`,
      now,
      now,
      id,
    );
    await db.runAsync('UPDATE workout_exercise SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
    await dissolveLoneSupersets(db, await workoutIdOf(db, id), now);
  });
}

/** Moves an exercise to `toIndex` among the workout's exercises. */
export async function moveWorkoutExercise(db: Db, id: string, toIndex: number): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    const rows = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM workout_exercise
       WHERE workout_id = (SELECT workout_id FROM workout_exercise WHERE id = ?) AND ${live}
       ORDER BY position`,
      id,
    );
    const ids = rows.map((r) => r.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(toIndex, ids.length)), 0, id);
    for (const [position, rowId] of ids.entries()) {
      await db.runAsync('UPDATE workout_exercise SET position = ?, updated_at = ? WHERE id = ?', position, now, rowId);
    }
  });
}

/**
 * Groups exercises into one superset. One that's already in a superset brings its whole group
 * along, so no partner is left behind in a superset of one.
 */
export async function createSuperset(db: Db, workoutExerciseIds: string[]): Promise<void> {
  if (workoutExerciseIds.length < 2) return;
  const supersetId = newId();
  const now = Date.now();
  const ids = JSON.stringify(workoutExerciseIds);
  await transaction(db, async () => {
    // Only this workout's rows: another workout can hold the same superset ids, as one started on
    // a watch from the same template does.
    const workoutId = await workoutIdOf(db, workoutExerciseIds[0]);
    const groups = await db.getAllAsync<{ superset_id: string }>(
      `SELECT DISTINCT superset_id FROM workout_exercise
       WHERE workout_id = ? AND id IN (SELECT value FROM json_each(?)) AND superset_id IS NOT NULL`,
      workoutId,
      ids,
    );
    await db.runAsync(
      `UPDATE workout_exercise SET superset_id = ?, updated_at = ?
       WHERE workout_id = ? AND ${live}
         AND (id IN (SELECT value FROM json_each(?)) OR superset_id IN (SELECT value FROM json_each(?)))`,
      supersetId,
      now,
      workoutId,
      ids,
      JSON.stringify(groups.map((group) => group.superset_id)),
    );
    await dissolveLoneSupersets(db, workoutId, now);
  });
}

export async function leaveSuperset(db: Db, workoutExerciseId: string): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    await db.runAsync(
      'UPDATE workout_exercise SET superset_id = NULL, updated_at = ? WHERE id = ?',
      now,
      workoutExerciseId,
    );
    await dissolveLoneSupersets(db, await workoutIdOf(db, workoutExerciseId), now);
  });
}

export async function dissolveLoneSupersets(db: Db, workoutId: string, now: number): Promise<void> {
  await db.runAsync(
    `UPDATE workout_exercise SET superset_id = NULL, updated_at = ?
     WHERE workout_id = ? AND ${live} AND superset_id IN (
       SELECT superset_id FROM workout_exercise WHERE workout_id = ? AND ${live}
       GROUP BY superset_id HAVING COUNT(*) < 2
     )`,
    now,
    workoutId,
    workoutId,
  );
}

async function workoutIdOf(db: Db, workoutExerciseId: string): Promise<string> {
  const row = await db.getFirstAsync<{ workout_id: string }>(
    'SELECT workout_id FROM workout_exercise WHERE id = ?',
    workoutExerciseId,
  );
  return row?.workout_id ?? '';
}

/**
 * Adds a set with the values of the exercise's last set, which is usually what comes next. What
 * that leaves empty comes from the same set last time. In a finished workout the set is already done.
 */
export async function addSet(db: Db, workoutExerciseId: string): Promise<string> {
  let id = '';
  // In turn, so two quick taps read different last sets and don't land on one position.
  await transaction(db, async () => {
    const exercise = await db.getFirstAsync<{ exercise_id: string; workout_id: string; ended_at: number | null }>(
      `SELECT we.exercise_id, we.workout_id, w.ended_at FROM workout_exercise we JOIN workout w ON w.id = we.workout_id
       WHERE we.id = ?`,
      workoutExerciseId,
    );
    const sets = await db.getAllAsync<WorkoutSet>(
      `SELECT * FROM workout_set WHERE workout_exercise_id = ? AND ${live} ORDER BY position`,
      workoutExerciseId,
    );
    const last = sets.at(-1);
    const previous = exercise ? await getPreviousSets(db, exercise.exercise_id, exercise.workout_id) : [];
    const next = fillFromPrevious([...sets, { ...pickValues(last ?? empty), tag: 'normal' as const }], previous).at(-1)!;
    const position = (last?.position ?? -1) + 1;
    id = await insertSet(db, workoutExerciseId, position, 'normal', next, Date.now(), exercise?.ended_at ?? null);
  });
  return id;
}

const pickValues = ({ weight_kg, reps, seconds }: SetValues): SetValues => ({ weight_kg, reps, seconds });

/** Puts warm-up sets before an exercise's sets, in the order given. */
export async function addWarmupSets(
  db: Db,
  workoutExerciseId: string,
  warmups: { weight_kg: number; reps: number }[],
): Promise<void> {
  if (warmups.length === 0) return;
  await transaction(db, async () => {
    const now = Date.now();
    await db.runAsync(
      `UPDATE workout_set SET position = position + ?, updated_at = ? WHERE workout_exercise_id = ? AND ${live}`,
      warmups.length,
      now,
      workoutExerciseId,
    );
    for (const [position, { weight_kg, reps }] of warmups.entries()) {
      await insertSet(db, workoutExerciseId, position, 'warmup', { weight_kg, reps, seconds: null }, now);
    }
  });
}

export async function updateSet(
  db: Db,
  id: string,
  patch: Partial<Pick<WorkoutSet, 'tag' | 'weight_kg' | 'reps' | 'seconds' | 'rpe'>>,
): Promise<void> {
  await patchRow(db, 'workout_set', id, patch);
}

/** Marks a set done. Empty fields take the value from `fill` (usually the previous workout's set). */
export async function completeSet(db: Db, id: string, fill: SetValues = empty, at = Date.now()): Promise<void> {
  await db.runAsync(
    `UPDATE workout_set SET
       weight_kg = COALESCE(weight_kg, ?), reps = COALESCE(reps, ?), seconds = COALESCE(seconds, ?),
       completed_at = ?, updated_at = ?
     WHERE id = ?`,
    fill.weight_kg,
    fill.reps,
    fill.seconds,
    at,
    Date.now(),
    id,
  );
}

/**
 * Unchecks a set. A rest still running goes with it if it was the last one checked, which is what
 * started it (as on the watch): returns whether it went.
 */
export async function uncompleteSet(db: Db, id: string): Promise<boolean> {
  const now = Date.now();
  let restEnded = false;
  await transaction(db, async () => {
    const { changes } = await db.runAsync(
      `UPDATE workout SET rest_ends_at = NULL, rest_seconds = NULL, updated_at = ?
       WHERE rest_ends_at > ?
         AND id = (SELECT we.workout_id FROM workout_set s JOIN workout_exercise we ON we.id = s.workout_exercise_id WHERE s.id = ?)
         AND (SELECT completed_at FROM workout_set WHERE id = ?) = (
           SELECT MAX(s.completed_at) FROM workout_set s JOIN workout_exercise we ON we.id = s.workout_exercise_id
           WHERE we.workout_id = workout.id AND s.deleted_at IS NULL AND we.deleted_at IS NULL
         )`,
      now,
      now,
      id,
      id,
    );
    restEnded = changes > 0;
    await db.runAsync('UPDATE workout_set SET completed_at = NULL, updated_at = ? WHERE id = ?', now, id);
  });
  return restEnded;
}

/**
 * Carries a change to a set down: each value it changed from `before` goes to the unchecked sets
 * below with its tag that still held what it held, down to the first that didn't. So a new weight
 * on the first set reaches the sets still to do, and a set given its own weight keeps it.
 */
export const carryDown = (db: Db, id: string, before: SetValues): Promise<void> => transaction(db, () => carry(db, id, before));

async function carry(db: Db, id: string, before: SetValues): Promise<void> {
  const set = await db.getFirstAsync<WorkoutSet>('SELECT * FROM workout_set WHERE id = ?', id);
  if (!set) return;
  const below = await db.getAllAsync<WorkoutSet>(
    `SELECT * FROM workout_set WHERE workout_exercise_id = ? AND tag = ? AND position > ? AND ${live} ORDER BY position`,
    set.workout_exercise_id,
    set.tag,
    set.position,
  );
  const now = Date.now();
  for (const field of ['weight_kg', 'reps', 'seconds'] as const) {
    if (set[field] === before[field]) continue;
    for (const next of below) {
      if (next.completed_at != null || next[field] !== before[field]) break;
      await db.runAsync(`UPDATE workout_set SET ${field} = ?, updated_at = ? WHERE id = ?`, set[field], now, next.id);
    }
  }
}

/**
 * Changes a set's values and carries the change down in one go, so no screen shows one without the other. A change
 * begun while the set was `todo` comes to nothing once the set's been logged elsewhere, such as on a watch: a number
 * half typed never takes the place of what was lifted.
 */
export async function changeSet(db: Db, id: string, patch: Partial<SetValues>, before: SetValues, todo = false): Promise<void> {
  await transaction(db, async () => {
    if (todo) {
      const set = await db.getFirstAsync<{ completed_at: number | null }>('SELECT completed_at FROM workout_set WHERE id = ?', id);
      if (set?.completed_at != null) return;
    }
    for (const field of ['weight_kg', 'reps', 'seconds'] as const) {
      const value = patch[field];
      if (value === undefined) continue;
      await db.runAsync(`UPDATE workout_set SET ${field} = ?, updated_at = ? WHERE id = ?`, value, Date.now(), id);
    }
    await carry(db, id, before);
  });
}

/** Whether a set is one to hold for a time and still to do, in a workout that's running. */
export async function isToHold(db: Db, id: string): Promise<boolean> {
  const row = await db.getFirstAsync(
    `SELECT 1 FROM workout_set s
     JOIN workout_exercise we ON we.id = s.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     JOIN exercise e ON e.id = we.exercise_id
     WHERE s.id = ? AND s.completed_at IS NULL AND w.ended_at IS NULL AND e.kind = 'duration'
       AND s.deleted_at IS NULL AND we.deleted_at IS NULL AND w.deleted_at IS NULL`,
    id,
  );
  return row !== null;
}

export async function deleteSet(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await db.runAsync('UPDATE workout_set SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
}

export const restoreSet = (db: Db, id: string) => restoreRow(db, 'workout_set', id);

export async function updateWorkout(
  db: Db,
  id: string,
  patch: Partial<Pick<Workout, 'name' | 'notes' | 'started_at' | 'ended_at'>>,
): Promise<void> {
  await patchRow(db, 'workout', id, { ...patch, name: patch.name?.trim() || undefined });
}

/** Starts the rest timer, and returns when it ends. */
export async function startRest(db: Db, workoutId: string, seconds: number, at = Date.now()): Promise<number> {
  const endsAt = at + seconds * 1000;
  await db.runAsync(
    'UPDATE workout SET rest_ends_at = ?, rest_seconds = ?, updated_at = ? WHERE id = ?',
    endsAt,
    seconds,
    Date.now(),
    workoutId,
  );
  return endsAt;
}

/** Moves the end of the rest timer to a later time, keeping its start: with none running, it starts now. */
export async function moveRest(db: Db, workoutId: string, endsAt: number): Promise<void> {
  const now = Date.now();
  await db.runAsync(
    `UPDATE workout SET
       rest_seconds = MAX(1, (?1 - COALESCE(rest_ends_at - rest_seconds * 1000, ?2)) / 1000),
       rest_ends_at = ?1, updated_at = ?2
     WHERE id = ?3 AND ?1 > ?2 AND (rest_ends_at IS NULL OR rest_ends_at < ?1)`,
    endsAt,
    now,
    workoutId,
  );
}

/**
 * Shifts the running rest timer by `deltaSeconds`; the timer ends if no time is left. Returns when
 * it ends now, or null if it's over: read back in turn, so two quick taps each see the other's.
 */
export async function adjustRest(db: Db, workoutId: string, deltaSeconds: number): Promise<number | null> {
  const now = Date.now();
  let endsAt: number | null = null;
  await transaction(db, async () => {
    await db.runAsync(
      `UPDATE workout SET
         rest_ends_at = CASE WHEN rest_ends_at + ? > ? THEN rest_ends_at + ? END,
         rest_seconds = CASE WHEN rest_ends_at + ? > ? THEN MAX(rest_seconds + ?, 1) END,
         updated_at = ?
       WHERE id = ? AND rest_ends_at IS NOT NULL`,
      deltaSeconds * 1000,
      now,
      deltaSeconds * 1000,
      deltaSeconds * 1000,
      now,
      deltaSeconds,
      now,
      workoutId,
    );
    const row = await db.getFirstAsync<{ rest_ends_at: number | null }>(
      'SELECT rest_ends_at FROM workout WHERE id = ?',
      workoutId,
    );
    endsAt = row?.rest_ends_at ?? null;
  });
  return endsAt;
}

export async function endRest(db: Db, workoutId: string): Promise<void> {
  await db.runAsync(
    'UPDATE workout SET rest_ends_at = NULL, rest_seconds = NULL, updated_at = ? WHERE id = ?',
    Date.now(),
    workoutId,
  );
}

/**
 * Ends the rest that was over at `endsAt`, and no other: a phone that slept through it can find another running since,
 * started on a watch. It's dated when it was over, so that what a watch has done after is newer.
 */
export async function restOver(db: Db, workoutId: string, endsAt: number): Promise<void> {
  await db.runAsync(
    `UPDATE workout SET rest_ends_at = NULL, rest_seconds = NULL, updated_at = MAX(updated_at + 1, ?)
     WHERE id = ? AND rest_ends_at = ?`,
    endsAt,
    workoutId,
    endsAt,
  );
}

/** What `logSpokenSet` changed, for `unlogSpokenSet` to put back. */
export type SpokenLog = {
  workoutId: string;
  setId: string;
  before: SetValues;
  /** Whether the set was checked, and with it a rest started if `restEndsAt` is set. */
  checked: boolean;
  /** When the rest it started ends, or null if it started none. */
  restEndsAt: number | null;
  /** The rest that was running before, to go back to. */
  restBefore: RestState;
};

/**
 * Logs a set heard by voice: puts in what was said, then checks the set as a tap on it does, if it has what
 * checking needs once empty fields take `fill`, and starts `restSeconds` of rest when it's checked.
 */
export async function logSpokenSet(
  db: Db,
  { workoutId, setId, values, fill, kind, restSeconds, at }: {
    workoutId: string;
    setId: string;
    values: Partial<SetValues>;
    fill: SetValues;
    kind: ExerciseKind;
    restSeconds: number;
    /** When it was done, where that isn't now. */
    at?: number;
  },
): Promise<SpokenLog> {
  let log!: SpokenLog;
  await transaction(db, async () => {
    const set = await db.getFirstAsync<SetValues>('SELECT weight_kg, reps, seconds FROM workout_set WHERE id = ?', setId);
    const workout = await db.getFirstAsync<{ rest_ends_at: number | null; rest_seconds: number | null }>(
      'SELECT rest_ends_at, rest_seconds FROM workout WHERE id = ?',
      workoutId,
    );
    const before = set ?? empty;
    await db.runAsync(
      'UPDATE workout_set SET weight_kg = ?, reps = ?, seconds = ?, updated_at = ? WHERE id = ?',
      values.weight_kg !== undefined ? values.weight_kg : before.weight_kg,
      values.reps !== undefined ? values.reps : before.reps,
      values.seconds !== undefined ? values.seconds : before.seconds,
      Date.now(),
      setId,
    );
    const reps = values.reps ?? before.reps ?? fill.reps;
    const seconds = values.seconds ?? before.seconds ?? fill.seconds;
    const checked = kind === 'duration' ? seconds != null : reps != null;
    let restEndsAt: number | null = null;
    if (checked) {
      await completeSet(db, setId, fill, at);
      if (restSeconds > 0) restEndsAt = await startRest(db, workoutId, restSeconds, at);
      // Lifting again, the rest before it is over: one begun since the set was done isn't that.
      else if (workout?.rest_ends_at != null && workout.rest_ends_at - (workout.rest_seconds ?? 0) * 1000 <= (at ?? Date.now()))
        await endRest(db, workoutId);
    }
    log = {
      workoutId,
      setId,
      before,
      checked,
      restEndsAt,
      restBefore: { ends_at: workout?.rest_ends_at ?? null, seconds: workout?.rest_seconds ?? null },
    };
  });
  return log;
}

/** Takes back a set logged by voice: its values, its check and the rest it started. */
export async function unlogSpokenSet(db: Db, log: SpokenLog): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    await db.runAsync(
      'UPDATE workout_set SET weight_kg = ?, reps = ?, seconds = ?, completed_at = NULL, updated_at = ? WHERE id = ?',
      log.before.weight_kg,
      log.before.reps,
      log.before.seconds,
      now,
      log.setId,
    );
    if (log.restEndsAt != null || (log.checked && log.restBefore.ends_at != null))
      await restoreRest(db, log.workoutId, log.restBefore);
  });
}

/** What the rest timer was, for `restoreRest`. */
export type RestState = { ends_at: number | null; seconds: number | null };

export async function getRest(db: Db, workoutId: string): Promise<RestState> {
  const row = await db.getFirstAsync<{ rest_ends_at: number | null; rest_seconds: number | null }>(
    'SELECT rest_ends_at, rest_seconds FROM workout WHERE id = ?',
    workoutId,
  );
  return { ends_at: row?.rest_ends_at ?? null, seconds: row?.rest_seconds ?? null };
}

/** Puts back a rest that was running, if it still would be; else there's none. Returns when it ends. */
export async function restoreRest(db: Db, workoutId: string, before: RestState): Promise<number | null> {
  const now = Date.now();
  const running = before.ends_at != null && before.ends_at > now ? before : null;
  await db.runAsync(
    'UPDATE workout SET rest_ends_at = ?, rest_seconds = ?, updated_at = ? WHERE id = ?',
    running?.ends_at ?? null,
    running?.seconds ?? null,
    now,
    workoutId,
  );
  return running?.ends_at ?? null;
}

/** Ends the workout, dropping unchecked sets and exercises left with none. */
export async function finishWorkout(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    await db.runAsync(
      `UPDATE workout_set SET deleted_at = ?, updated_at = ?
       WHERE completed_at IS NULL AND ${live}
         AND workout_exercise_id IN (SELECT id FROM workout_exercise WHERE workout_id = ?)`,
      now,
      now,
      id,
    );
    await db.runAsync(
      `UPDATE workout_exercise SET deleted_at = ?, updated_at = ?
       WHERE workout_id = ? AND ${live}
         AND NOT EXISTS (SELECT 1 FROM workout_set ws WHERE ws.workout_exercise_id = workout_exercise.id AND ws.deleted_at IS NULL)`,
      now,
      now,
      id,
    );
    await dissolveLoneSupersets(db, id, now);
    await db.runAsync(
      'UPDATE workout SET ended_at = ?, rest_ends_at = NULL, rest_seconds = NULL, updated_at = ? WHERE id = ?',
      now,
      now,
      id,
    );
  });
}

/** Deletes a workout, finished or in progress, with everything in it. */
export async function deleteWorkout(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    await db.runAsync(
      `UPDATE workout_set SET deleted_at = ?, updated_at = ?
       WHERE ${live} AND workout_exercise_id IN (SELECT id FROM workout_exercise WHERE workout_id = ?)`,
      now,
      now,
      id,
    );
    await db.runAsync(
      `UPDATE workout_exercise SET deleted_at = ?, updated_at = ? WHERE workout_id = ? AND ${live}`,
      now,
      now,
      id,
    );
    await db.runAsync('UPDATE workout SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
  });
}

export async function getWorkoutDetail(db: Db, id: string): Promise<WorkoutDetail | null> {
  const workout = await db.getFirstAsync<Workout>(`SELECT * FROM workout WHERE id = ? AND ${live}`, id);
  if (!workout) return null;

  const exercises = await db.getAllAsync<WorkoutExercise>(
    `SELECT * FROM workout_exercise WHERE workout_id = ? AND ${live} ORDER BY position`,
    id,
  );
  const catalog = await db.getAllAsync<Exercise>(
    `SELECT * FROM exercise WHERE id IN (SELECT exercise_id FROM workout_exercise WHERE workout_id = ? AND ${live})`,
    id,
  );
  const sets = await db.getAllAsync<WorkoutSet>(
    `SELECT * FROM workout_set
     WHERE ${live} AND workout_exercise_id IN (SELECT id FROM workout_exercise WHERE workout_id = ? AND ${live})
     ORDER BY position`,
    id,
  );
  const byId = new Map(catalog.map((e) => [e.id, e]));
  return {
    ...workout,
    // One whose exercise isn't here yet, on a phone still fetching an account's data, waits for it.
    exercises: exercises.flatMap((we) => {
      const exercise = byId.get(we.exercise_id);
      return exercise ? [{ ...we, exercise, sets: sets.filter((s) => s.workout_exercise_id === we.id) }] : [];
    }),
  };
}

/** A record set on the finish screen, with the best it beat. */
export type FinishRecord = {
  set_id: string;
  exercise_id: string;
  name: string;
  kind: ExerciseKind;
  /** The exercise's own unit; null follows the app's. */
  unit: Unit | null;
  set: SetValues;
  before: SetValues;
};

/** An exercise of the workout with something done, with its best set. */
export type FinishExercise = {
  /** The workout's entry: an exercise done twice shows twice. */
  id: string;
  exercise_id: string;
  name: string;
  kind: ExerciseKind;
  unit: Unit | null;
  set_count: number;
  /** The best set by `setScore`; null when none counts, as with only warm-ups. */
  best: SetValues | null;
  /** It holds the exercise's record set. */
  record: boolean;
};

export type FinishSummary = {
  name: string;
  notes: string;
  /** Counts finished workouts: this was your Nth. */
  number: number;
  started_at: number;
  ended_at: number;
  seconds: number;
  volume_kg: number;
  set_count: number;
  /** Exercises whose best set beat every earlier workout. */
  record_count: number;
  /** Those best sets, one per exercise that set a record. */
  record_set_ids: string[];
  records: FinishRecord[];
  exercises: FinishExercise[];
  /** More volume than any earlier workout from the same template, or of the same name without one. */
  strongest: boolean;
};

export async function getFinishSummary(db: Db, id: string): Promise<FinishSummary | null> {
  const workout = await getWorkoutDetail(db, id);
  if (!workout || workout.ended_at == null) return null;
  const count = await db.getFirstAsync<{ number: number }>(
    `SELECT COUNT(*) AS number FROM workout
     WHERE ended_at IS NOT NULL AND ${live}
       AND (started_at, rowid) <= (SELECT started_at, rowid FROM workout WHERE id = ?)`,
    id,
  );
  const sets = workout.exercises.flatMap((e) => e.sets).filter((s) => s.completed_at != null);
  let volume = 0;
  for (const s of sets) if (s.tag !== 'warmup') volume += Math.max(s.weight_kg ?? 0, 0) * (s.reps ?? 0);

  const records = await workoutRecords(db, workout);
  const recordIds = new Set(records.map((r) => r.set_id));

  const exercises: FinishExercise[] = [];
  for (const entry of workout.exercises) {
    const done = entry.sets.filter((s) => s.completed_at != null);
    if (done.length === 0) continue;
    let best: WorkoutSet | null = null;
    for (const s of done) {
      const score = setScore(s, entry.exercise.kind);
      if (score > 0 && (!best || score > setScore(best, entry.exercise.kind))) best = s;
    }
    exercises.push({
      id: entry.id,
      exercise_id: entry.exercise_id,
      name: entry.exercise.name,
      kind: entry.exercise.kind,
      unit: entry.exercise.unit,
      set_count: done.length,
      best: best && { weight_kg: best.weight_kg, reps: best.reps, seconds: best.seconds },
      record: done.some((s) => recordIds.has(s.id)),
    });
  }

  return {
    name: workout.name,
    notes: workout.notes,
    number: count?.number ?? 1,
    started_at: workout.started_at,
    ended_at: workout.ended_at,
    seconds: Math.round((workout.ended_at - workout.started_at) / 1000),
    volume_kg: volume,
    set_count: sets.length,
    record_count: records.length,
    record_set_ids: records.map((r) => r.set_id),
    records,
    exercises,
    strongest: volume > 0 && (await isStrongest(db, workout, volume)),
  };
}

/** The workout's new bests: for each exercise, its best set where that beat every earlier workout's. */
async function workoutRecords(db: Db, workout: WorkoutDetail): Promise<FinishRecord[]> {
  const records: FinishRecord[] = [];
  for (const exercise of new Map(workout.exercises.map((e) => [e.exercise_id, e.exercise])).values()) {
    const mine = workout.exercises.filter((e) => e.exercise_id === exercise.id).flatMap((e) => e.sets);
    const before = await getEarlierBestSet(db, exercise.id, workout.id);
    const record = recordSetId(mine, before?.score ?? null, exercise.kind);
    const set = mine.find((s) => s.id === record);
    if (set && before) {
      records.push({
        set_id: set.id,
        exercise_id: exercise.id,
        name: exercise.name,
        kind: exercise.kind,
        unit: exercise.unit,
        set: { weight_kg: set.weight_kg, reps: set.reps, seconds: set.seconds },
        before: { weight_kg: before.weight_kg, reps: before.reps, seconds: before.seconds },
      });
    }
  }
  return records;
}

/** The new bests of every workout finished since `since`, newest workout first, each with when it was. */
export async function listRecordsSince(db: Db, since: number): Promise<(FinishRecord & { at: number })[]> {
  const ids = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM workout WHERE ended_at IS NOT NULL AND ${live} AND started_at >= ?
     ORDER BY started_at DESC, rowid DESC`,
    since,
  );
  const records: (FinishRecord & { at: number })[] = [];
  for (const { id } of ids) {
    const workout = await getWorkoutDetail(db, id);
    if (workout) for (const record of await workoutRecords(db, workout)) records.push({ ...record, at: workout.started_at });
  }
  return records;
}

/** The finished workout before this one from the same template, or of the same name without one. */
export async function getPreviousWorkout(db: Db, id: string): Promise<WorkoutDetail | null> {
  const row = await db.getFirstAsync<{ id: string }>(
    `SELECT w.id FROM workout w, workout this
     WHERE this.id = ?1 AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND w.id != this.id
       AND (w.started_at, w.rowid) < (this.started_at, this.rowid)
       AND (CASE WHEN this.template_id IS NULL THEN w.template_id IS NULL AND w.name = this.name
            ELSE w.template_id = this.template_id END)
     ORDER BY w.started_at DESC, w.rowid DESC
     LIMIT 1`,
    id,
  );
  return row ? getWorkoutDetail(db, row.id) : null;
}

/** Whether `volume` beats every earlier finished workout from the same template, or of the same name without one. */
async function isStrongest(db: Db, workout: Workout, volume: number): Promise<boolean> {
  const row = await db.getFirstAsync<{ best: number | null; earlier: number }>(
    `SELECT MAX(volume) AS best, COUNT(*) AS earlier FROM (
       SELECT COALESCE(SUM(CASE WHEN ws.tag != 'warmup' THEN MAX(COALESCE(ws.weight_kg, 0), 0) * COALESCE(ws.reps, 0) END), 0) AS volume
       FROM workout w
       LEFT JOIN workout_exercise we ON we.workout_id = w.id AND we.deleted_at IS NULL
       LEFT JOIN workout_set ws ON ws.workout_exercise_id = we.id AND ${done}
       WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND w.id != ?1
         AND (w.started_at, w.rowid) < (SELECT started_at, rowid FROM workout WHERE id = ?1)
         AND (CASE WHEN ?2 IS NULL THEN w.template_id IS NULL AND w.name = ?3 ELSE w.template_id = ?2 END)
       GROUP BY w.id)`,
    workout.id,
    workout.template_id,
    workout.name,
  );
  return (row?.earlier ?? 0) > 0 && volume > (row?.best ?? 0);
}

/** The days of the week beginning `weekStart`, Monday first, with a finished workout: 0 to 6. */
export async function getTrainingDays(db: Db, weekStart: number): Promise<number[]> {
  const rows = await db.getAllAsync<{ started_at: number }>(
    `SELECT started_at FROM workout
     WHERE ended_at IS NOT NULL AND ${live} AND started_at >= ? AND started_at < ?`,
    weekStart,
    addDays(weekStart, 7),
  );
  const days = new Set<number>();
  for (const { started_at } of rows) {
    for (let day = 6; day >= 0; day--) {
      if (started_at >= addDays(weekStart, day)) {
        days.add(day);
        break;
      }
    }
  }
  return [...days].sort((a, b) => a - b);
}

/** A finished workout of a week, for the Week card: its day, 0 for Monday, and what it added up to. */
export type WeekWorkout = Pick<FinishSummary, 'name' | 'seconds' | 'volume_kg' | 'set_count'> & { day: number };

/** The finished workouts begun in the week beginning `weekStart`, in order, counted as the finish screen counts them. */
export async function getWeekWorkouts(db: Db, weekStart: number): Promise<WeekWorkout[]> {
  const rows = await db.getAllAsync<{ id: string; started_at: number }>(
    `SELECT id, started_at FROM workout
     WHERE ended_at IS NOT NULL AND ${live} AND started_at >= ? AND started_at < ?
     ORDER BY started_at`,
    weekStart,
    addDays(weekStart, 7),
  );
  const week: WeekWorkout[] = [];
  for (const { id, started_at } of rows) {
    const summary = await getFinishSummary(db, id);
    if (!summary) continue;
    let day = 6;
    while (day > 0 && started_at < addDays(weekStart, day)) day--;
    const { name, seconds, volume_kg, set_count } = summary;
    week.push({ day, name, seconds, volume_kg, set_count });
  }
  return week;
}

/** Finished workouts started on the day beginning `dayStart`, and since that week's Monday. */
export async function countWorkouts(db: Db, dayStart: number): Promise<{ today: number; week: number }> {
  const row = await db.getFirstAsync<{ today: number | null; week: number }>(
    `SELECT SUM(started_at >= ?) AS today, COUNT(*) AS week FROM workout
     WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at < ?`,
    dayStart,
    startOfWeek(dayStart),
    addDays(dayStart, 1),
  );
  return { today: row?.today ?? 0, week: row?.week ?? 0 };
}

/** The latest finished workout, by when it began: null before the first. */
export async function getLastWorkout(db: Db): Promise<Pick<Workout, 'id' | 'name' | 'started_at'> | null> {
  return db.getFirstAsync<Pick<Workout, 'id' | 'name' | 'started_at'>>(
    `SELECT id, name, started_at FROM workout WHERE ended_at IS NOT NULL AND ${live}
     ORDER BY started_at DESC, rowid DESC LIMIT 1`,
  );
}

/** When the latest finished workout that began before `at` began, leaving out `except`: null if none did. */
export async function getLastStartBefore(db: Db, at: number, except: string | null): Promise<number | null> {
  const row = await db.getFirstAsync<{ started_at: number }>(
    `SELECT started_at FROM workout
     WHERE ended_at IS NOT NULL AND ${live} AND started_at < ? AND id IS NOT ?
     ORDER BY started_at DESC, rowid DESC LIMIT 1`,
    at,
    except,
  );
  return row?.started_at ?? null;
}

/** How long the template's latest finished workout took, in seconds: null before it's been done. */
export async function getLastTemplateSeconds(db: Db, templateId: string): Promise<number | null> {
  const row = await db.getFirstAsync<{ seconds: number }>(
    `SELECT (ended_at - started_at) / 1000 AS seconds FROM workout
     WHERE template_id = ? AND ended_at IS NOT NULL AND ${live}
     ORDER BY started_at DESC, rowid DESC LIMIT 1`,
    templateId,
  );
  return row?.seconds ?? null;
}

/** How long each template's latest finished workout took, in seconds. */
export async function lastSecondsByTemplate(db: Db): Promise<Map<string, number>> {
  // With MAX, SQLite takes the row's other columns from the latest workout.
  const rows = await db.getAllAsync<{ template_id: string; seconds: number }>(
    `SELECT template_id, MAX(started_at), (ended_at - started_at) / 1000 AS seconds FROM workout
     WHERE template_id IS NOT NULL AND ended_at IS NOT NULL AND ${live}
     GROUP BY template_id`,
  );
  return new Map(rows.map((row) => [row.template_id, row.seconds]));
}

/** Every finished workout with its totals, for stats and the calendar. Warm-ups don't count. */
export async function listTrainingLog(db: Db): Promise<TrainingEntry[]> {
  return db.getAllAsync<TrainingEntry>(
    `SELECT w.id, w.name, w.started_at, w.ended_at,
       COALESCE(SUM(CASE WHEN ws.tag != 'warmup' THEN MAX(COALESCE(ws.weight_kg, 0), 0) * COALESCE(ws.reps, 0) END), 0) AS volume_kg,
       COALESCE(SUM(CASE WHEN ws.tag != 'warmup' THEN COALESCE(ws.reps, 0) END), 0) AS reps
     FROM workout w
     LEFT JOIN workout_exercise we ON we.workout_id = w.id AND we.deleted_at IS NULL
     LEFT JOIN workout_set ws ON ws.workout_exercise_id = we.id AND ${done}
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL
     GROUP BY w.id
     ORDER BY w.started_at`,
  );
}

export async function listHistory(db: Db): Promise<WorkoutSummary[]> {
  const workouts = await db.getAllAsync<Workout & { set_count: number; volume_kg: number }>(
    `SELECT w.*,
       COUNT(ws.id) AS set_count,
       COALESCE(SUM(CASE WHEN ws.tag != 'warmup' THEN MAX(COALESCE(ws.weight_kg, 0), 0) * COALESCE(ws.reps, 0) END), 0) AS volume_kg
     FROM workout w
     LEFT JOIN workout_exercise we ON we.workout_id = w.id AND we.deleted_at IS NULL
     LEFT JOIN workout_set ws ON ws.workout_exercise_id = we.id AND ${done}
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL
     GROUP BY w.id
     ORDER BY w.started_at DESC, w.rowid DESC`,
  );
  // Each exercise of every finished workout with its best set, oldest first, so records can be
  // counted in one pass without reading every set.
  const entries = await db.getAllAsync<{
    workout_id: string;
    exercise_id: string;
    name: string;
    muscle: Muscle;
    set_count: number;
    best: number;
  }>(
    `SELECT w.id AS workout_id, e.id AS exercise_id, e.name, e.muscle, COUNT(ws.id) AS set_count, MAX(${scoreSql}) AS best
     FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     JOIN exercise e ON e.id = we.exercise_id
     WHERE ${done} AND we.deleted_at IS NULL AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
     GROUP BY we.id
     ORDER BY w.started_at, w.rowid, we.position`,
  );

  const details = new Map<string, Pick<WorkoutSummary, 'exercises' | 'record_count'>>();
  const earlierBest = new Map<string, number>();
  for (const [workoutId, mine] of group(entries, (e) => e.workout_id)) {
    let record_count = 0;
    // An exercise done twice in a workout is one exercise: its best is the better of the two.
    for (const [exerciseId, same] of group(mine, (e) => e.exercise_id)) {
      const best = Math.max(...same.map((e) => e.best));
      const before = earlierBest.get(exerciseId) ?? 0;
      if (before > 0 && best > before) record_count++;
      earlierBest.set(exerciseId, Math.max(before, best));
    }
    details.set(workoutId, { exercises: mine.map(({ name, muscle, set_count }) => ({ name, muscle, set_count })), record_count });
  }
  return workouts.map((w) => ({ ...w, ...(details.get(w.id) ?? { exercises: [], record_count: 0 }) }));
}

/** Groups items by key, keeping the order each key first appears in. */
function group<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = groups.get(k);
    if (list) list.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

/** Sets from the last finished workout before `workoutId` that included the exercise. */
export async function getPreviousSets(db: Db, exerciseId: string, workoutId: string | null): Promise<WorkoutSet[]> {
  return db.getAllAsync<WorkoutSet>(
    `SELECT ws.* FROM workout_set ws
     WHERE ${done} AND ws.workout_exercise_id = (
       SELECT we.id FROM workout_exercise we JOIN workout w ON w.id = we.workout_id
       WHERE we.exercise_id = ?1 AND we.deleted_at IS NULL
         AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
         AND (?2 IS NULL OR (w.started_at, w.rowid) < (SELECT started_at, rowid FROM workout WHERE id = ?2))
       ORDER BY w.started_at DESC, w.rowid DESC, we.position
       LIMIT 1
     )
     ORDER BY ws.position`,
    exerciseId,
    workoutId,
  );
}

/**
 * A template's sets as a workout starts them: each with what was done in its place last time,
 * so they match Previous, and the template's own values where there was no such set.
 */
export function lastTimeFirst<T extends SetValues & { tag: SetTag }>(sets: T[], previous: WorkoutSet[]): T[] {
  const matches = matchPrevious(
    sets.map((set, i) => ({ id: String(i), tag: set.tag })),
    previous,
  );
  const started = sets.map((set, i) => {
    const match = matches.get(String(i));
    return match ? { ...set, weight_kg: match.weight_kg, reps: match.reps, seconds: match.seconds } : set;
  });
  return fillFromPrevious(started, previous);
}

/**
 * Fills each set's empty values from its match last time (see `matchPrevious`), or, past the sets
 * there were last time, from the set above it with the same tag. Values already there stay.
 */
export function fillFromPrevious<T extends SetValues & { tag: SetTag }>(sets: T[], previous: WorkoutSet[]): T[] {
  const matches = matchPrevious(
    sets.map((set, i) => ({ id: String(i), tag: set.tag })),
    previous,
  );
  const above = new Map<SetTag, SetValues>();
  return sets.map((set, i) => {
    const source = matches.get(String(i)) ?? above.get(set.tag);
    const filled = source
      ? {
          ...set,
          weight_kg: set.weight_kg ?? source.weight_kg,
          reps: set.reps ?? source.reps,
          seconds: set.seconds ?? source.seconds,
        }
      : set;
    above.set(set.tag, filled);
    return filled;
  });
}

/**
 * Pairs each set with the previous workout's set that has the same tag and the same
 * position among sets with that tag: the 2nd warm-up matches the previous 2nd warm-up.
 */
export function matchPrevious<T extends Pick<WorkoutSet, 'id' | 'tag'>, P extends Pick<WorkoutSet, 'tag'>>(
  sets: T[],
  previous: P[],
): Map<string, P> {
  const pools = new Map<SetTag, P[]>();
  for (const p of previous) {
    pools.set(p.tag, [...(pools.get(p.tag) ?? []), p]);
  }
  const seen = new Map<SetTag, number>();
  const matches = new Map<string, P>();
  for (const s of sets) {
    const index = seen.get(s.tag) ?? 0;
    seen.set(s.tag, index + 1);
    const match = pools.get(s.tag)?.[index];
    if (match) matches.set(s.id, match);
  }
  return matches;
}
