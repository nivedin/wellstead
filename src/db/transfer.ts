import { inferKind, toHevyCsv, type ImportedWorkout, type ParsedFile } from '@/lib/workout-csv';

import { folded, nameKey } from './exercise-library';
import { newId } from './id';
import { transaction } from './transaction';
import { equipments, type Db, type Equipment, type Exercise, type ExerciseKind, type WorkoutSet } from './types';

export { nameKey };

/** Two workouts are the same if they share a name and their start falls in the same minute. */
export const workoutKey = (name: string, startedAt: number) => `${name.trim().toLowerCase()}|${Math.floor(startedAt / 60000)}`;

export type Unmatched = {
  name: string;
  kind: ExerciseKind;
  /** Library exercises with similar names, closest first. */
  suggestions: Exercise[];
};

export type ImportPlan = {
  /** Workouts not already in the log. */
  workouts: ImportedWorkout[];
  /** Workouts in the file that are already in the log. They're shown, never imported. */
  logged: ImportedWorkout[];
  /** Exercise names in the file, by match key, that matched an exercise here. */
  matched: Map<string, string>;
  unmatched: Unmatched[];
};

const words = (name: string) => new Set(folded(name).match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);

function similarity(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / (a.size + b.size - shared || 1);
}

export async function planImport(db: Db, file: ParsedFile): Promise<ImportPlan> {
  const existing = await db.getAllAsync<{ name: string; started_at: number }>(
    'SELECT name, started_at FROM workout WHERE deleted_at IS NULL AND ended_at IS NOT NULL',
  );
  const seen = new Set(existing.map((w) => workoutKey(w.name, w.started_at)));
  const workouts: ImportedWorkout[] = [];
  const logged: ImportedWorkout[] = [];
  for (const w of file.workouts) {
    const key = workoutKey(w.name, w.started_at);
    if (seen.has(key)) {
      logged.push(w);
      continue;
    }
    seen.add(key);
    workouts.push(w);
  }

  const library = await db.getAllAsync<Exercise>('SELECT * FROM exercise WHERE deleted_at IS NULL');
  const byKey = new Map(library.map((e) => [nameKey(e.name), e]));

  const matched = new Map<string, string>();
  const unknown = new Map<string, { name: string; sets: ImportedWorkout['exercises'][number]['sets'] }>();
  for (const w of workouts) {
    for (const e of w.exercises) {
      const key = nameKey(e.name);
      const hit = byKey.get(key);
      if (hit) matched.set(key, hit.id);
      else unknown.set(key, { name: e.name, sets: [...(unknown.get(key)?.sets ?? []), ...e.sets] });
    }
  }

  const unmatched = [...unknown.values()].map(({ name, sets }) => {
    const kind = inferKind(sets);
    const target = words(name);
    const suggestions = library
      .map((e) => ({ e, score: similarity(target, words(e.name)) + (e.kind === kind ? 0.01 : 0) }))
      .filter((s) => s.score > 0.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((s) => s.e);
    return { name, kind, suggestions };
  });

  return { workouts, logged, matched, unmatched };
}

/** Stable across re-reading the file, so leaving a workout out survives changing its unit. */
export const importKey = (w: ImportedWorkout) => `${w.name}|${w.started_at}`;

/** Totals for a list of workouts: sets, distinct exercises, weight × reps, and the date span. */
export function summarize(workouts: ImportedWorkout[]) {
  let sets = 0;
  let volumeKg = 0;
  const exercises = new Set<string>();
  for (const w of workouts) {
    for (const e of w.exercises) {
      exercises.add(nameKey(e.name));
      for (const s of e.sets) {
        sets++;
        if (s.tag !== 'warmup') volumeKg += (s.weight_kg ?? 0) * (s.reps ?? 0);
      }
    }
  }
  const starts = workouts.map((w) => w.started_at);
  return {
    sets,
    volumeKg,
    exercises: exercises.size,
    first: starts.length ? Math.min(...starts) : null,
    last: starts.length ? Math.max(...starts) : null,
  };
}

/** The plan with only some workouts, and only the unknown exercises those use. */
export function narrowPlan(plan: ImportPlan, keep: (workout: ImportedWorkout) => boolean): ImportPlan {
  const workouts = plan.workouts.filter(keep);
  const used = new Set(workouts.flatMap((w) => w.exercises.map((e) => nameKey(e.name))));
  return { ...plan, workouts, unmatched: plan.unmatched.filter((u) => used.has(nameKey(u.name))) };
}

/** "Bench Press (Barbell)" → barbell. */
function equipmentFromName(name: string): Equipment {
  const hint = /\(([^)]+)\)\s*$/.exec(name)?.[1].toLowerCase() ?? '';
  return equipments.find((e) => hint.includes(e)) ?? (hint.includes('smith') ? 'machine' : 'other');
}

/**
 * Writes the planned workouts. `choices` maps an unmatched name's key to an existing exercise id,
 * or to null to create it as a new exercise. One transaction, so a failure writes nothing.
 * Returns how many workouts were added.
 */
export async function runImport(
  db: Db,
  plan: ImportPlan,
  choices: Map<string, string | null>,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const now = Date.now();
  const ids = new Map(plan.matched);
  await transaction(db, async () => {
    for (const u of plan.unmatched) {
      const key = nameKey(u.name);
      const chosen = choices.get(key);
      if (chosen) {
        ids.set(key, chosen);
        continue;
      }
      const id = newId();
      await db.runAsync(
        `INSERT INTO exercise (id, name, kind, equipment, muscle, is_custom, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'full_body', 1, ?, ?)`,
        id,
        u.name.trim(),
        u.kind,
        equipmentFromName(u.name),
        now,
        now,
      );
      ids.set(key, id);
    }

    // Other apps write the help a machine gives as a plain number; here it's weight taken off.
    const assisted = new Set(
      (
        await db.getAllAsync<{ id: string }>(
          "SELECT id FROM exercise WHERE kind = 'bodyweight_reps' AND equipment = 'machine'",
        )
      ).map((e) => e.id),
    );

    for (const [done, w] of plan.workouts.entries()) {
      const workoutId = newId();
      await db.runAsync(
        `INSERT INTO workout (id, name, notes, started_at, ended_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        workoutId,
        w.name,
        w.notes,
        w.started_at,
        Math.max(w.ended_at, w.started_at),
        now,
        now,
      );
      const supersets = new Map<string, string>();
      const exercises: Value[][] = [];
      const sets: Value[][] = [];
      for (const [position, e] of w.exercises.entries()) {
        const exerciseId = ids.get(nameKey(e.name))!;
        if (e.superset && !supersets.has(e.superset)) supersets.set(e.superset, newId());
        const workoutExerciseId = newId();
        const superset = e.superset ? supersets.get(e.superset)! : null;
        exercises.push([workoutExerciseId, workoutId, exerciseId, position, superset, e.notes, now, now]);
        for (const [i, s] of e.sets.entries()) {
          const weight = assisted.has(exerciseId) && s.weight_kg ? -Math.abs(s.weight_kg) : s.weight_kg;
          sets.push([newId(), workoutExerciseId, i, s.tag, weight, s.reps, s.seconds, s.rpe, w.ended_at, now, now]);
        }
      }
      await insertRows(
        db,
        'workout_exercise (id, workout_id, exercise_id, position, superset_id, notes, created_at, updated_at)',
        exercises,
      );
      await insertRows(
        db,
        'workout_set (id, workout_exercise_id, position, tag, weight_kg, reps, seconds, rpe, completed_at, created_at, updated_at)',
        sets,
      );
      onProgress?.(done + 1, plan.workouts.length);
    }
  });
  return plan.workouts.length;
}

/** Every finished workout as a Hevy-style CSV, oldest first. */
export async function exportCsv(db: Db): Promise<string> {
  const rows = await db.getAllAsync<
    WorkoutSet & {
      workout_id: string;
      workout_name: string;
      workout_notes: string;
      started_at: number;
      ended_at: number;
      exercise_name: string;
      we_id: string;
      superset_id: string | null;
      exercise_notes: string;
    }
  >(
    `SELECT ws.*, w.id AS workout_id, w.name AS workout_name, w.notes AS workout_notes, w.started_at, w.ended_at,
       e.name AS exercise_name, we.id AS we_id, we.superset_id, we.notes AS exercise_notes
     FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     JOIN exercise e ON e.id = we.exercise_id
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND we.deleted_at IS NULL AND ws.deleted_at IS NULL
     ORDER BY w.started_at, w.rowid, we.position, ws.position`,
  );
  const workouts: ImportedWorkout[] = [];
  let lastExercise = '';
  for (const r of rows) {
    let w = workouts.at(-1);
    if (!w || (w as { id?: string }).id !== r.workout_id) {
      w = Object.assign(
        { name: r.workout_name, notes: r.workout_notes, started_at: r.started_at, ended_at: r.ended_at, exercises: [] },
        { id: r.workout_id },
      );
      workouts.push(w);
      lastExercise = '';
    }
    if (lastExercise !== r.we_id) {
      w.exercises.push({ name: r.exercise_name, notes: r.exercise_notes, superset: r.superset_id, sets: [] });
      lastExercise = r.we_id;
    }
    w.exercises.at(-1)!.sets.push({ tag: r.tag, weight_kg: r.weight_kg, reps: r.reps, seconds: r.seconds, rpe: r.rpe });
  }
  return toHevyCsv(workouts);
}

type Value = string | number | null;

/** Many rows a statement: years of history is tens of thousands of sets, and each statement is a trip to the database. */
async function insertRows(db: Db, into: string, rows: Value[][]): Promise<void> {
  const PER_STATEMENT = 50;
  for (let i = 0; i < rows.length; i += PER_STATEMENT) {
    const some = rows.slice(i, i + PER_STATEMENT);
    const one = `(${some[0].map(() => '?').join(', ')})`;
    await db.runAsync(`INSERT INTO ${into} VALUES ${some.map(() => one).join(', ')}`, ...some.flat());
  }
}
