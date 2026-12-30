import { startOfDay } from '../lib/days';
import { endsBreak, suggestTarget, usualJump, type Suggestion } from '../lib/progression';
import type { PlannedWorkout } from '../lib/recommend';
import { nearOf } from '../lib/tabs/near';
import { plannedWork } from '../lib/today';
import { WATCH_VERSION, watchWorkout, type WatchPlan, type WatchWorkout } from '../lib/watch-sync';
import { getExerciseSessions } from './recommend';
import { getSettings } from './settings';
import { transaction } from './transaction';
import type { Db, Exercise, SetValues, Template, TemplateExercise, TemplateSet, Workout } from './types';
import {
  deleteWorkout,
  dissolveLoneSupersets,
  finishWorkout,
  getActiveWorkout,
  getLastStartBefore,
  getPreviousSets,
  getWorkoutDetail,
  lastTimeFirst,
  listHistory,
  matchPrevious,
} from './workouts';

const live = 'deleted_at IS NULL';
const HISTORY_LENGTH = 20;
const TAKEN_IN_LENGTH = 100;

async function getRecentWorkouts(db: Db) {
  const recent = (await listHistory(db)).slice(0, HISTORY_LENGTH);
  const workouts = [];
  for (const summary of recent) {
    const detail = await getWorkoutDetail(db, summary.id);
    if (detail && summary.ended_at != null) workouts.push({ summary, detail, ended_at: summary.ended_at });
  }
  return workouts;
}

async function getTakenIn(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM workout WHERE ended_at IS NOT NULL OR deleted_at IS NOT NULL
     ORDER BY started_at DESC LIMIT ?`,
    TAKEN_IN_LENGTH,
  );
  return rows.map((row) => row.id);
}

/** Every template with its sets and each exercise's target, worked out here so the watch needn't. */
export async function getWatchPlan(
  db: Db,
  {
    fill,
    text,
    up_next,
  }: Pick<WatchPlan, 'fill' | 'text'> & {
    up_next: { template_id: string | null; reason: string | null; planned?: PlannedWorkout | null } | null;
  },
  now: number,
): Promise<WatchPlan> {
  const { unit, training_goal: goal, default_rest_seconds: defaultRest } = await getSettings(db);
  const templates = await db.getAllAsync<Template>(`SELECT * FROM template WHERE ${live} ORDER BY position`);
  const entries = await db.getAllAsync<
    Pick<TemplateExercise, 'id' | 'template_id' | 'exercise_id' | 'superset_id'> &
      Pick<Exercise, 'name' | 'muscle' | 'kind' | 'equipment' | 'unit'> & { rest_seconds: number }
  >(
    `SELECT te.id, te.template_id, te.exercise_id, te.superset_id, e.name, e.muscle, e.kind, e.equipment, e.unit,
       COALESCE(te.rest_seconds, e.rest_seconds, ?) AS rest_seconds
     FROM template_exercise te
     JOIN exercise e ON e.id = te.exercise_id
     JOIN template t ON t.id = te.template_id
     WHERE te.deleted_at IS NULL AND t.deleted_at IS NULL
     ORDER BY te.position`,
    defaultRest,
  );
  const sets = await db.getAllAsync<TemplateSet>(`SELECT * FROM template_set WHERE ${live} ORDER BY position`);
  const recent = await getRecentWorkouts(db);
  const planned = up_next?.planned;
  const plannedExercises = planned
    ? await db.getAllAsync<Exercise>(
        `SELECT * FROM exercise WHERE id IN (${planned.exercise_ids.map(() => '?').join(', ')})`,
        ...planned.exercise_ids,
      )
    : [];

  const targets = new Map<string, Suggestion | null>();
  const previous = new Map<string, Awaited<ReturnType<typeof getPreviousSets>>>();
  // A workout begun now: if it ends a break, its targets ease back, as the phone's card says.
  const afterBreak = endsBreak(await getLastStartBefore(db, now, null), startOfDay(now));
  const exercises = recent.flatMap(({ detail }) =>
    detail.exercises.map(({ exercise, exercise_id }) => ({ ...exercise, exercise_id })),
  );
  const fromPlan = plannedExercises.map((exercise) => ({ ...exercise, exercise_id: exercise.id }));
  for (const entry of [...entries, ...exercises, ...fromPlan]) {
    if (targets.has(entry.exercise_id)) continue;
    const sessions = await getExerciseSessions(db, entry.exercise_id, null);
    targets.set(
      entry.exercise_id,
      suggestTarget({ sessions, exercise: entry, goal, unit: entry.unit ?? unit, now, afterBreak }),
    );
    previous.set(entry.exercise_id, await getPreviousSets(db, entry.exercise_id, null));
  }

  return {
    v: WATCH_VERSION,
    day: startOfDay(now),
    unit,
    fill,
    text,
    up_next: up_next && {
      template_id: up_next.template_id,
      reason: up_next.reason,
      planned: planned
        ? {
            name: planned.name,
            body: bodyOf(plannedExercises.map((exercise) => ({ ...exercise, sets: previous.get(exercise.id)?.length ?? 0 }))),
            exercises: planned.exercise_ids.flatMap((id) => {
              const exercise = plannedExercises.find((row) => row.id === id);
              const sets = previous.get(id) ?? [];
              if (!exercise || sets.length === 0) return [];
              return {
                exercise_id: id,
                name: exercise.name,
                kind: exercise.kind,
                superset_id: null,
                rest_seconds: exercise.rest_seconds ?? defaultRest,
                unit: exercise.unit,
                step: usualJump(exercise.equipment, exercise.unit ?? unit),
                target: targets.get(id) ?? null,
                sets: sets.map(({ tag, weight_kg, reps, seconds }) => ({
                  tag,
                  weight_kg,
                  reps,
                  seconds,
                  previous: { weight_kg, reps, seconds },
                })),
              };
            }),
          }
        : null,
    },
    history: recent.map(({ summary, detail, ended_at }) => ({
      id: summary.id,
      template_id: detail.template_id,
      name: summary.name,
      started_at: summary.started_at,
      ended_at,
      volume_kg: summary.volume_kg,
      record_count: summary.record_count,
      body: bodyOf(detail.exercises.map(({ exercise, sets }) => ({ ...exercise, sets: sets.length }))),
      exercises: detail.exercises.map((entry) => {
        const past = matchPrevious(entry.sets, previous.get(entry.exercise_id) ?? []);
        return {
          exercise_id: entry.exercise_id,
          name: entry.exercise.name,
          kind: entry.exercise.kind,
          superset_id: entry.superset_id,
          rest_seconds: entry.rest_seconds ?? entry.exercise.rest_seconds ?? defaultRest,
          unit: entry.exercise.unit,
          step: usualJump(entry.exercise.equipment, entry.exercise.unit ?? unit),
          target: targets.get(entry.exercise_id) ?? null,
          sets: entry.sets.map(({ id, tag, weight_kg, reps, seconds }) => ({
            tag,
            weight_kg,
            reps,
            seconds,
            previous: values(past.get(id)),
          })),
        };
      }),
    })),
    taken_in: await getTakenIn(db),
    templates: templates.map((template) => ({
      id: template.id,
      name: template.name,
      body: bodyOf(
        entries
          .filter((entry) => entry.template_id === template.id)
          .map((entry) => ({ ...entry, sets: sets.filter((set) => set.template_exercise_id === entry.id).length })),
      ),
      exercises: entries
        .filter((entry) => entry.template_id === template.id)
        .map((entry) => {
          const own = sets.filter((set) => set.template_exercise_id === entry.id);
          const past = matchPrevious(own, previous.get(entry.exercise_id) ?? []);
          // Started on the watch, it begins where the phone would: last time's values first.
          const starting = lastTimeFirst(own, previous.get(entry.exercise_id) ?? []);
          return {
            exercise_id: entry.exercise_id,
            name: entry.name,
            kind: entry.kind,
            superset_id: entry.superset_id,
            rest_seconds: entry.rest_seconds,
            unit: entry.unit,
            step: usualJump(entry.equipment, entry.unit ?? unit),
            target: targets.get(entry.exercise_id) ?? null,
            sets: starting.map(({ id, tag, weight_kg, reps, seconds }) => ({
              tag,
              weight_kg,
              reps,
              seconds,
              previous: values(past.get(id)),
            })),
          };
        }),
    })),
  };
}

const bodyOf = (exercises: Parameters<typeof plannedWork>[0]) => nearOf(plannedWork(exercises));

function values(set: SetValues | undefined): SetValues | null {
  return set ? { weight_kg: set.weight_kg, reps: set.reps, seconds: set.seconds } : null;
}

/**
 * What earlier workouts say about each exercise of the running one. It can't change while that
 * runs, and this is asked for at every set checked, so it's read once for each exercise.
 */
let past: {
  key: string;
  exercises: Map<string, { target: Suggestion | null; previous: Awaited<ReturnType<typeof getPreviousSets>> }>;
} | null = null;

/** The running workout as the watch shows it. */
export async function getWatchWorkout(db: Db, id: string): Promise<WatchWorkout | null> {
  const detail = await getWorkoutDetail(db, id);
  if (!detail) return null;
  const { unit, training_goal: goal, default_rest_seconds: defaultRest } = await getSettings(db);
  const key = `${id}|${goal}|${unit}`;
  if (past?.key !== key) past = { key, exercises: new Map() };
  const targets = new Map<string, Suggestion | null>();
  const previous = new Map<string, SetValues>();
  // Asked once, and only when some target isn't known yet.
  let afterBreak: boolean | undefined;
  for (const { exercise_id, exercise, sets } of detail.exercises) {
    // Its target is rounded to its own unit, so a change of that asks again.
    const own = exercise.unit ?? unit;
    let known = past.exercises.get(`${exercise_id}|${own}`);
    if (!known) {
      const sessions = await getExerciseSessions(db, exercise_id, id);
      afterBreak ??= endsBreak(await getLastStartBefore(db, detail.started_at, id), startOfDay(detail.started_at));
      known = {
        target: suggestTarget({ sessions, exercise, goal, unit: own, now: detail.started_at, afterBreak }),
        previous: await getPreviousSets(db, exercise_id, id),
      };
      past.exercises.set(`${exercise_id}|${own}`, known);
    }
    targets.set(exercise_id, known.target);
    for (const [setId, match] of matchPrevious(sets, known.previous)) previous.set(setId, values(match)!);
  }
  return watchWorkout(detail, targets, previous, defaultRest, unit);
}

async function insertWatchWorkout(db: Db, doc: WatchWorkout): Promise<void> {
  const ended = doc.ended_at != null;
  await transaction(db, async () => {
    await db.runAsync(
      // The template may have gone since the watch last heard, as after signing out and back in.
      `INSERT INTO workout (id, template_id, name, started_at, ended_at, rest_ends_at, rest_seconds, created_at, updated_at)
       VALUES (?, (SELECT id FROM template WHERE id = ?), ?, ?, ?, ?, ?, ?, ?)`,
      doc.id,
      doc.template_id,
      doc.name,
      doc.started_at,
      doc.ended_at,
      ended ? null : doc.rest_ends_at,
      ended ? null : doc.rest_seconds,
      doc.started_at,
      doc.updated_at,
    );
    let position = 0;
    for (const exercise of doc.exercises) {
      // A finished workout keeps only what was done, as `finishWorkout` leaves it.
      const sets = ended ? exercise.sets.filter((s) => s.completed_at != null) : exercise.sets;
      if (ended && sets.length === 0) continue;
      // So may an exercise; the rest of the workout is still worth keeping.
      if (!(await db.getFirstAsync('SELECT 1 FROM exercise WHERE id = ?', exercise.exercise_id))) continue;
      await db.runAsync(
        `INSERT INTO workout_exercise (id, workout_id, exercise_id, position, superset_id, rest_seconds, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        exercise.id,
        doc.id,
        exercise.exercise_id,
        position++,
        exercise.superset_id,
        exercise.rest_seconds,
        doc.started_at,
        doc.updated_at,
      );
      for (const [index, set] of sets.entries()) {
        await db.runAsync(
          `INSERT INTO workout_set (id, workout_exercise_id, position, tag, weight_kg, reps, seconds, completed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          set.id,
          exercise.id,
          index,
          set.tag,
          set.weight_kg,
          set.reps,
          set.seconds,
          set.completed_at,
          doc.started_at,
          set.updated_at,
        );
      }
    }
    await dissolveLoneSupersets(db, doc.id, doc.updated_at);
  });
}

async function mergeWatchWorkout(db: Db, doc: WatchWorkout): Promise<void> {
  await transaction(db, async () => {
    for (const exercise of doc.exercises) {
      for (const set of exercise.sets) {
        await db.runAsync(
          `UPDATE workout_set SET weight_kg = ?, reps = ?, seconds = ?, completed_at = ?, updated_at = ?
           WHERE id = ? AND updated_at < ?`,
          set.weight_kg,
          set.reps,
          set.seconds,
          set.completed_at,
          set.updated_at,
          set.id,
          set.updated_at,
        );
      }
    }
    await db.runAsync(
      'UPDATE workout SET rest_ends_at = ?, rest_seconds = ?, updated_at = ? WHERE id = ? AND updated_at < ?',
      doc.rest_ends_at,
      doc.rest_seconds,
      doc.updated_at,
      doc.id,
      doc.updated_at,
    );
  });
}

/**
 * Takes in a workout from the watch; safe to repeat. True once it has nothing more to give, so it
 * can be forgotten. A workout that started beside another one on this phone waits until it's
 * finished, then saves as its own: two workouts are never merged.
 */
export async function applyWatchWorkout(db: Db, doc: WatchWorkout): Promise<boolean> {
  const finished = doc.ended_at != null;
  const row = await db.getFirstAsync<Workout>('SELECT * FROM workout WHERE id = ?', doc.id);

  if (row?.deleted_at != null) return true;
  if (doc.discarded) {
    if (row && row.ended_at == null) await deleteWorkout(db, row.id);
    return true;
  }
  // Before the workout is finished here, so a save to Apple Health running meanwhile already skips it.
  if (finished && doc.health_saved) {
    await db.runAsync('INSERT OR IGNORE INTO health_by_watch (workout_id) VALUES (?)', doc.id);
  }
  if (!row) {
    if (!finished && (await getActiveWorkout(db))) return false;
    await insertWatchWorkout(db, doc);
    return finished;
  }

  await mergeWatchWorkout(db, doc);
  if (finished && row.ended_at == null) {
    await finishWorkout(db, row.id);
    await db.runAsync('UPDATE workout SET ended_at = ?, updated_at = ? WHERE id = ?', doc.ended_at, Date.now(), row.id);
  }
  return finished;
}
