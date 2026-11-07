import { addDays, startOfWeek } from '../lib/days';
import { recordSetId, setScore } from '../lib/progress';
import type { PlannedWorkout } from '../lib/recommend';
import type { TrainingEntry } from '../lib/training';
import { getEarlierSets } from './exercises';
import { newId } from './id';
import { patchRow } from './patch';
import type {
  Db,
  Exercise,
  ExerciseKind,
  SetTag,
  SetValues,
  TemplateExercise,
  TemplateSet,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from './types';

export type WorkoutDetail = Workout & {
  exercises: (WorkoutExercise & { exercise: Exercise; sets: WorkoutSet[] })[];
};

export type WorkoutSummary = Workout & {
  /** Each entry with sets, in order. */
  exercises: { name: string; set_count: number }[];
  set_count: number;
  volume_kg: number;
  /** Exercises whose best set beat every earlier workout. */
  record_count: number;
};

const live = 'deleted_at IS NULL';

export async function getActiveWorkout(db: Db): Promise<Workout | null> {
  return db.getFirstAsync<Workout>(
    `SELECT * FROM workout WHERE ended_at IS NULL AND ${live} ORDER BY started_at DESC LIMIT 1`,
  );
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
        'SELECT name, notes FROM template WHERE id = ?',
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

/** Starts a new workout with a past one's exercises and sets, none of them checked. */
export async function copyWorkout(db: Db, workoutId: string): Promise<string | null> {
  const workout = await getWorkoutDetail(db, workoutId);
  if (!workout) return null;
  return insertWorkout(db, workout);
}

async function insertWorkout(db: Db, plan: Plan): Promise<string> {
  if (await getActiveWorkout(db)) throw new Error('A workout is already in progress');

  const id = newId();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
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

async function insertSet(
  db: Db,
  workoutExerciseId: string,
  position: number,
  tag: SetTag,
  values: SetValues,
  now: number,
): Promise<string> {
  const id = newId();
  await db.runAsync(
    `INSERT INTO workout_set (id, workout_exercise_id, position, tag, weight_kg, reps, seconds, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    workoutExerciseId,
    position,
    tag,
    values.weight_kg,
    values.reps,
    values.seconds,
    now,
    now,
  );
  return id;
}

const empty: SetValues = { weight_kg: null, reps: null, seconds: null };

export async function addExercisesToWorkout(db: Db, workoutId: string, exerciseIds: string[]): Promise<void> {
  const now = Date.now();
  await db.withTransactionAsync(async () => {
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
      await insertSet(db, weId, 0, 'normal', first, now);
    }
  });
}

export async function updateWorkoutExercise(
  db: Db,
  id: string,
  patch: Partial<Pick<WorkoutExercise, 'exercise_id' | 'notes' | 'rest_seconds'>>,
): Promise<void> {
  await patchRow(db, 'workout_exercise', id, patch);
}

export async function removeWorkoutExercise(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await db.withTransactionAsync(async () => {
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
  await db.withTransactionAsync(async () => {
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

/** Groups exercises into one superset. Exercises already in a superset join the new one. */
export async function createSuperset(db: Db, workoutExerciseIds: string[]): Promise<void> {
  if (workoutExerciseIds.length < 2) return;
  const supersetId = newId();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    for (const id of workoutExerciseIds) {
      await db.runAsync(
        'UPDATE workout_exercise SET superset_id = ?, updated_at = ? WHERE id = ?',
        supersetId,
        now,
        id,
      );
    }
  });
}

export async function leaveSuperset(db: Db, workoutExerciseId: string): Promise<void> {
  const now = Date.now();
  await db.withTransactionAsync(async () => {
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
 * that leaves empty comes from the same set last time.
 */
export async function addSet(db: Db, workoutExerciseId: string): Promise<string> {
  const exercise = await db.getFirstAsync<{ exercise_id: string; workout_id: string }>(
    'SELECT exercise_id, workout_id FROM workout_exercise WHERE id = ?',
    workoutExerciseId,
  );
  const sets = await db.getAllAsync<WorkoutSet>(
    `SELECT * FROM workout_set WHERE workout_exercise_id = ? AND ${live} ORDER BY position`,
    workoutExerciseId,
  );
  const last = sets.at(-1);
  const previous = exercise ? await getPreviousSets(db, exercise.exercise_id, exercise.workout_id) : [];
  const next = fillFromPrevious([...sets, { ...pickValues(last ?? empty), tag: 'normal' as const }], previous).at(-1)!;
  return insertSet(db, workoutExerciseId, (last?.position ?? -1) + 1, 'normal', next, Date.now());
}

const pickValues = ({ weight_kg, reps, seconds }: SetValues): SetValues => ({ weight_kg, reps, seconds });

export async function updateSet(
  db: Db,
  id: string,
  patch: Partial<Pick<WorkoutSet, 'tag' | 'weight_kg' | 'reps' | 'seconds' | 'rpe'>>,
): Promise<void> {
  await patchRow(db, 'workout_set', id, patch);
}

/** Marks a set done. Empty fields take the value from `fill` (usually the previous workout's set). */
export async function completeSet(db: Db, id: string, fill: SetValues = empty): Promise<void> {
  const now = Date.now();
  await db.runAsync(
    `UPDATE workout_set SET
       weight_kg = COALESCE(weight_kg, ?), reps = COALESCE(reps, ?), seconds = COALESCE(seconds, ?),
       completed_at = ?, updated_at = ?
     WHERE id = ?`,
    fill.weight_kg,
    fill.reps,
    fill.seconds,
    now,
    now,
    id,
  );
}

export async function uncompleteSet(db: Db, id: string): Promise<void> {
  await db.runAsync('UPDATE workout_set SET completed_at = NULL, updated_at = ? WHERE id = ?', Date.now(), id);
}

export async function deleteSet(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await db.runAsync('UPDATE workout_set SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
}

export async function updateWorkout(
  db: Db,
  id: string,
  patch: Partial<Pick<Workout, 'name' | 'notes' | 'started_at' | 'ended_at'>>,
): Promise<void> {
  await patchRow(db, 'workout', id, { ...patch, name: patch.name?.trim() || undefined });
}

export async function startRest(db: Db, workoutId: string, seconds: number): Promise<void> {
  const now = Date.now();
  await db.runAsync(
    'UPDATE workout SET rest_ends_at = ?, rest_seconds = ?, updated_at = ? WHERE id = ?',
    now + seconds * 1000,
    seconds,
    now,
    workoutId,
  );
}

/** Shifts the running rest timer by `deltaSeconds`; the timer ends if no time is left. */
export async function adjustRest(db: Db, workoutId: string, deltaSeconds: number): Promise<void> {
  const now = Date.now();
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
}

export async function endRest(db: Db, workoutId: string): Promise<void> {
  await db.runAsync(
    'UPDATE workout SET rest_ends_at = NULL, rest_seconds = NULL, updated_at = ? WHERE id = ?',
    Date.now(),
    workoutId,
  );
}

/** Ends the workout, dropping unchecked sets and exercises left with none. */
export async function finishWorkout(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await db.withTransactionAsync(async () => {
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
  await db.withTransactionAsync(async () => {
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
    exercises: exercises.map((we) => ({
      ...we,
      exercise: byId.get(we.exercise_id)!,
      sets: sets.filter((s) => s.workout_exercise_id === we.id),
    })),
  };
}

export type FinishSummary = {
  name: string;
  /** Counts finished workouts: this was your Nth. */
  number: number;
  seconds: number;
  volume_kg: number;
  set_count: number;
  /** Exercises whose best set beat every earlier workout. */
  record_count: number;
  /** Those best sets, one per exercise that set a record. */
  record_set_ids: string[];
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
  const sets = workout.exercises.flatMap((e) => e.sets);
  let volume = 0;
  for (const s of sets) if (s.tag !== 'warmup') volume += Math.max(s.weight_kg ?? 0, 0) * (s.reps ?? 0);

  const records: string[] = [];
  for (const exercise of new Map(workout.exercises.map((e) => [e.exercise_id, e.exercise])).values()) {
    const mine = workout.exercises.filter((e) => e.exercise_id === exercise.id).flatMap((e) => e.sets);
    const earlier = (await getEarlierSets(db, exercise.id, id)).map((s) => setScore(s, exercise.kind));
    const record = recordSetId(mine, earlier.length > 0 ? Math.max(...earlier) : null, exercise.kind);
    if (record) records.push(record);
  }

  return {
    name: workout.name,
    number: count?.number ?? 1,
    seconds: Math.round((workout.ended_at - workout.started_at) / 1000),
    volume_kg: volume,
    set_count: sets.length,
    record_count: records.length,
    record_set_ids: records,
  };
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

/** Every finished workout with its totals, for stats and the calendar. Warm-ups don't count. */
export async function listTrainingLog(db: Db): Promise<TrainingEntry[]> {
  return db.getAllAsync<TrainingEntry>(
    `SELECT w.id, w.name, w.started_at, w.ended_at,
       COALESCE(SUM(CASE WHEN ws.tag != 'warmup' THEN MAX(COALESCE(ws.weight_kg, 0), 0) * COALESCE(ws.reps, 0) END), 0) AS volume_kg,
       COALESCE(SUM(CASE WHEN ws.tag != 'warmup' THEN COALESCE(ws.reps, 0) END), 0) AS reps
     FROM workout w
     LEFT JOIN workout_exercise we ON we.workout_id = w.id AND we.deleted_at IS NULL
     LEFT JOIN workout_set ws ON ws.workout_exercise_id = we.id AND ws.deleted_at IS NULL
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
     LEFT JOIN workout_set ws ON ws.workout_exercise_id = we.id AND ws.deleted_at IS NULL
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL
     GROUP BY w.id
     ORDER BY w.started_at DESC, w.rowid DESC`,
  );
  // Every set of every finished workout, oldest first, so records can be counted in one pass.
  const sets = await db.getAllAsync<
    WorkoutSet & { workout_id: string; entry_id: string; exercise_id: string; name: string; kind: ExerciseKind }
  >(
    `SELECT ws.*, w.id AS workout_id, we.id AS entry_id, e.id AS exercise_id, e.name, e.kind
     FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     JOIN exercise e ON e.id = we.exercise_id
     WHERE ws.deleted_at IS NULL AND we.deleted_at IS NULL AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
     ORDER BY w.started_at, w.rowid, we.position, ws.position`,
  );

  const details = new Map<string, Pick<WorkoutSummary, 'exercises' | 'record_count'>>();
  const earlierBest = new Map<string, number>();
  for (const [workoutId, mine] of group(sets, (s) => s.workout_id)) {
    const exercises = [...group(mine, (s) => s.entry_id).values()].map((entry) => ({
      name: entry[0].name,
      set_count: entry.length,
    }));
    let record_count = 0;
    for (const [exerciseId, exerciseSets] of group(mine, (s) => s.exercise_id)) {
      const kind = exerciseSets[0].kind;
      const before = earlierBest.get(exerciseId) ?? null;
      if (recordSetId(exerciseSets, before, kind)) record_count++;
      earlierBest.set(exerciseId, Math.max(before ?? 0, ...exerciseSets.map((s) => setScore(s, kind))));
    }
    details.set(workoutId, { exercises, record_count });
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
     WHERE ws.deleted_at IS NULL AND ws.workout_exercise_id = (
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
export function matchPrevious<T extends Pick<WorkoutSet, 'id' | 'tag'>>(
  sets: T[],
  previous: WorkoutSet[],
): Map<string, WorkoutSet> {
  const pools = new Map<SetTag, WorkoutSet[]>();
  for (const p of previous) {
    pools.set(p.tag, [...(pools.get(p.tag) ?? []), p]);
  }
  const seen = new Map<SetTag, number>();
  const matches = new Map<string, WorkoutSet>();
  for (const s of sets) {
    const index = seen.get(s.tag) ?? 0;
    seen.set(s.tag, index + 1);
    const match = pools.get(s.tag)?.[index];
    if (match) matches.set(s.id, match);
  }
  return matches;
}
