import { startOfDay } from '../lib/days';
import { heartSummary, type HeartSample } from '../lib/heart';
import { toDisplayWeight } from '../lib/units';
import {
  LOOK_BACK,
  MAX_MINUTES,
  MAX_REVIEWED,
  MAX_SETS,
  MAX_WORKOUT_NAME,
  usualRest,
  type ReviewedSet,
  type ReviewedTotals,
  type WorkoutChange,
  type WorkoutReview,
  type WorkoutReviewRequest,
} from '../lib/workout-review-protocol';

import { newId } from './id';
import { toAiExercises } from './program';
import { getSettings } from './settings';
import { getTemplateDraft, writeTemplate, type TemplateDraft } from './templates';
import { transaction } from './transaction';
import type { Db, Exercise, Unit, WorkoutSet } from './types';
import { getFinishSummary, getWorkoutDetail, type WorkoutDetail } from './workouts';

/** Times before that are looked at for each exercise. */
const EARLIER = 4;
/** About how long a rep takes: what's left of the time between two checks was rest. */
const REP_SECONDS = 3.5;
/** Sets checked closer together than this were checked in one go, after the fact. */
const BURST = 15;
/** A gap this long wasn't a rest: the phone was put down, or the workout was. */
const LONGEST_REST = 15 * 60;
/** How old a pulse reading may be to stand for the moment a set began. */
const PULSE_AGE = 30_000;

type Done = WorkoutSet & { completed_at: number };
type Entry = WorkoutDetail['exercises'][number];

const isDone = (s: WorkoutSet): s is Done => s.completed_at !== null;
const isWorking = (s: Pick<WorkoutSet, 'tag'>) => s.tag !== 'warmup';
/** An entry's working sets that were done: as many as the server takes. */
const reviewedSets = (entry: Entry) => entry.sets.filter(isDone).filter(isWorking).slice(0, MAX_SETS);
const effort = (s: WorkoutSet) => s.seconds ?? (s.reps ?? 0) * REP_SECONDS;

/**
 * About how long was rested before each set of an entry, in seconds: the time since the set before was checked, less
 * the set itself. Null where it can't be told: its first set, one after another exercise's, as in a superset, and
 * sets checked in one go.
 */
function restsBefore(entry: Entry, all: Done[]): Map<string, number | null> {
  const rests = new Map<string, number | null>();
  for (const set of entry.sets.filter(isDone)) {
    const before = all[all.indexOf(set) - 1];
    const gap = before && before.workout_exercise_id === entry.id ? (set.completed_at - before.completed_at) / 1000 : 0;
    const rest = Math.round((gap - effort(set)) / 5) * 5;
    rests.set(set.id, gap < BURST || gap > LONGEST_REST || rest < 5 ? null : rest);
  }
  return rests;
}

const inOrder = (workout: WorkoutDetail) =>
  workout.exercises.flatMap((e) => e.sets.filter(isDone)).sort((a, b) => a.completed_at - b.completed_at);

const toReviewed = (s: WorkoutSet, unit: Unit): ReviewedSet => ({
  weight: s.weight_kg ? toDisplayWeight(s.weight_kg, unit) : null,
  reps: s.reps,
  seconds: s.seconds,
});

function totals(workout: WorkoutDetail, unit: Unit): ReviewedTotals {
  const sets = workout.exercises.flatMap((e) => e.sets).filter(isDone);
  const kg = sets.filter(isWorking).reduce((sum, s) => sum + Math.max(s.weight_kg ?? 0, 0) * (s.reps ?? 0), 0);
  return {
    minutes: Math.min(
      MAX_MINUTES,
      Math.max(1, Math.round(((workout.ended_at ?? workout.started_at) - workout.started_at) / 60_000)),
    ),
    sets: sets.length,
    volume: Math.round(toDisplayWeight(kg, unit)),
  };
}

export type WorkoutFacts = {
  request: WorkoutReviewRequest;
  /**
   * The request's exercises in order: what each is, its place in the template, null when it isn't in one, and when each
   * of its sets was checked.
   */
  exercises: { exercise: Exercise; template_exercise_id: string | null; checked: number[] }[];
};

/** Whether a finished workout has anything to review: a working set that was done. */
export async function canReview(db: Db, id: string): Promise<boolean> {
  const row = await db.getFirstAsync(
    `SELECT 1 FROM workout w JOIN workout_exercise we ON we.workout_id = w.id AND we.deleted_at IS NULL
     JOIN workout_set ws ON ws.workout_exercise_id = we.id
       AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL AND ws.tag != 'warmup'
     WHERE w.id = ? AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL LIMIT 1`,
    id,
  );
  return row !== null;
}

/** The last times each was done before a workout, newest first. */
async function earlierIds(db: Db, sql: string, id: string, limit: number, ...rest: string[]): Promise<string[]> {
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT w.id FROM workout w JOIN workout this ON this.id = ?1
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND (w.started_at, w.rowid) < (this.started_at, this.rowid)
       AND ${sql}
     ORDER BY w.started_at DESC, w.rowid DESC LIMIT ${limit}`,
    id,
    ...rest,
  );
  return rows.map((r) => r.id);
}

/**
 * What AI Review is told about a finished workout: each exercise's working sets with their rests, what was planned, and
 * the times before. `heart` is its heart rate, given only when sending it was allowed. Null for one with nothing done.
 */
export async function getWorkoutFacts(db: Db, id: string, heart: HeartSample[] | null): Promise<WorkoutFacts | null> {
  const workout = await getWorkoutDetail(db, id);
  if (!workout || workout.ended_at === null) return null;
  const settings = await getSettings(db);
  const template = workout.template_id ? await getTemplateDraft(db, workout.template_id) : null;
  const done = inOrder(workout);

  const read = new Map<string, WorkoutDetail>();
  const earlier = async (workoutId: string) => {
    if (!read.has(workoutId)) read.set(workoutId, (await getWorkoutDetail(db, workoutId))!);
    return read.get(workoutId)!;
  };
  const day = startOfDay(workout.started_at);
  const daysBefore = (at: number) => Math.round((day - startOfDay(at)) / 86_400_000);

  const facts: WorkoutFacts['exercises'] = [];
  const reviewed: WorkoutReviewRequest['exercises'] = [];
  const taken = new Set<string>();
  for (const entry of workout.exercises) {
    const sets = reviewedSets(entry);
    if (sets.length === 0 || reviewed.length === MAX_REVIEWED) continue;
    const { exercise } = entry;
    const unit = exercise.unit ?? settings.unit;
    const planned = template?.exercises.find((e) => e.exercise_id === entry.exercise_id && !taken.has(e.id));
    if (planned) taken.add(planned.id);
    const rest = (planned ?? entry).rest_seconds ?? exercise.rest_seconds ?? settings.default_rest_seconds;
    const rests = restsBefore(entry, done);

    const ids = await earlierIds(
      db,
      `EXISTS (SELECT 1 FROM workout_exercise we JOIN workout_set ws ON ws.workout_exercise_id = we.id
        WHERE we.workout_id = w.id AND we.exercise_id = ?2 AND we.deleted_at IS NULL
          AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL AND ws.tag != 'warmup')`,
      id,
      EARLIER,
      entry.exercise_id,
    );
    const before: (typeof reviewed)[number]['before'] = [];
    for (const earlierId of ids) {
      const then = await earlier(earlierId);
      const same = then.exercises.find((e) => e.exercise_id === entry.exercise_id && e.sets.some((s) => isDone(s) && isWorking(s)));
      if (!same) continue;
      const working = reviewedSets(same);
      const known = restsBefore(same, inOrder(then));
      before.push({
        days: daysBefore(then.started_at),
        rest: usualRest(working.map((s) => known.get(s.id) ?? null)),
        sets: working.map((s) => toReviewed(s, unit)),
      });
    }

    facts.push({ exercise, template_exercise_id: planned?.id ?? null, checked: sets.map((s) => s.completed_at) });
    reviewed.push({
      ...toAiExercises([exercise])[0],
      unit,
      planned: { sets: planned ? planned.sets.filter(isWorking).length : null, rest: rest || null },
      superset: entry.superset_id !== null,
      sets: sets.map((s) => ({
        ...toReviewed(s, unit),
        rest: rests.get(s.id) ?? null,
        pulse: heart && pulseAt(heart, s.completed_at - effort(s) * 1000),
      })),
      before,
    });
  }
  if (reviewed.length === 0) return null;

  const same = await earlierIds(
    db,
    `CASE WHEN this.template_id IS NULL THEN w.template_id IS NULL AND w.name = this.name
          ELSE w.template_id = this.template_id END`,
    id,
    LOOK_BACK,
  );
  const before: WorkoutReviewRequest['before'] = [];
  for (const earlierId of same) {
    const then = await earlier(earlierId);
    before.push({ days: daysBefore(then.started_at), ...totals(then, settings.unit) });
  }

  const summary = heart && heartSummary(heart);
  return {
    request: {
      goal: settings.training_goal,
      unit: settings.unit,
      name: workout.name.trim().slice(0, MAX_WORKOUT_NAME) || 'Workout',
      logged: (await getFinishSummary(db, id))?.number ?? 1,
      ...totals(workout, settings.unit),
      exercises: reviewed,
      before,
      heart: summary && { average: summary.average, highest: summary.max },
      changeable: template !== null,
    },
    exercises: facts,
  };
}

/** The last reading before `at`, if it's fresh. */
function pulseAt(heart: HeartSample[], at: number): number | null {
  const reading = heart.findLast(([time]) => time <= at);
  return reading && at - reading[0] <= PULSE_AGE ? reading[1] : null;
}

/** A review as it's kept: what it said, and the exercises it numbered, as they were. */
export type KeptReview = {
  review: WorkoutReview;
  exercises: { id: string; name: string; template_exercise_id: string | null }[];
  /** What each change changes from: a rest in seconds, null when off, or a number of sets. */
  from: (number | null)[];
  /** The changes saved to the template, by their place in the review. */
  saved: number[];
  /** Whether the workout's heart rate was sent. */
  heart: boolean;
};

/**
 * Kept on this phone only, one a workout: it may speak of heart rate, which never syncs. A deleted workout's goes
 * by trigger, and one whose workout is gone for good in `dropOrphanReviews`.
 */
export async function keepWorkoutReview(db: Db, workoutId: string, kept: KeptReview): Promise<void> {
  await db.runAsync(
    `INSERT INTO workout_review (workout_id, data, created_at) VALUES (?, ?, ?)
     ON CONFLICT (workout_id) DO UPDATE SET data = excluded.data`,
    workoutId,
    JSON.stringify(kept),
    Date.now(),
  );
}

export async function getWorkoutReview(db: Db, workoutId: string): Promise<KeptReview | null> {
  const row = await db.getFirstAsync<{ data: string }>('SELECT data FROM workout_review WHERE workout_id = ?', workoutId);
  if (!row) return null;
  try {
    return JSON.parse(row.data) as KeptReview;
  } catch {
    return null;
  }
}

/** A review as it comes, ready to keep. */
export const toKeep = (review: WorkoutReview, { request, exercises }: WorkoutFacts): KeptReview => ({
  review,
  exercises: exercises.map(({ exercise, template_exercise_id }) => ({ id: exercise.id, name: exercise.name, template_exercise_id })),
  from: review.changes.map(({ kind, exercise }) => request.exercises[exercise].planned[kind]),
  saved: [],
  heart: request.heart !== null,
});

/** Only safe once every workout this phone will have is here, as `dropOrphanHearts`. */
export async function dropOrphanReviews(db: Db): Promise<void> {
  await db.runAsync('DELETE FROM workout_review WHERE workout_id NOT IN (SELECT id FROM workout WHERE deleted_at IS NULL)');
}

/**
 * Changes the workout's template as its review said, for next time: `chosen` are the changes by their place in it.
 * Answers with the template as it was, for `undoWorkoutChanges`; null when the template is gone.
 */
export async function saveWorkoutChanges(db: Db, workoutId: string, chosen: number[]): Promise<TemplateDraft | null> {
  let before: TemplateDraft | null = null;
  await transaction(db, async () => {
    const kept = await getWorkoutReview(db, workoutId);
    const workout = await getWorkoutDetail(db, workoutId);
    const template = workout?.template_id ? await getTemplateDraft(db, workout.template_id) : null;
    if (!kept || !template) return;
    const changed = chosen.reduce((draft, i) => {
      const change = kept.review.changes[i];
      const place = change && kept.exercises[change.exercise]?.template_exercise_id;
      return place ? withChange(draft, place, change) : draft;
    }, template);
    before = template;
    await writeTemplate(db, changed, Date.now());
    await keepWorkoutReview(db, workoutId, { ...kept, saved: chosen });
  });
  return before;
}

/** Puts the template back as it was before `saveWorkoutChanges`. */
export async function undoWorkoutChanges(db: Db, workoutId: string, before: TemplateDraft): Promise<void> {
  await transaction(db, async () => {
    await writeTemplate(db, before, Date.now());
    const kept = await getWorkoutReview(db, workoutId);
    if (kept) await keepWorkoutReview(db, workoutId, { ...kept, saved: [] });
  });
}

/** Rest is set as it is; sets are added like the last working one, or taken off the end, and warm-ups stay. */
function withChange(draft: TemplateDraft, place: string, { kind, to }: WorkoutChange): TemplateDraft {
  return {
    ...draft,
    exercises: draft.exercises.map((e) => {
      if (e.id !== place) return e;
      if (kind === 'rest') return { ...e, rest_seconds: to };
      const working = e.sets.filter(isWorking);
      const like = working.findLast((s) => s.tag === 'normal') ?? working.at(-1);
      const kept = new Set(working.slice(0, to));
      const added = Array.from({ length: Math.max(0, to - working.length) }, () => ({
        ...(like ?? { weight_kg: null, reps: null, seconds: null }),
        id: newId(),
        tag: 'normal' as const,
      }));
      return { ...e, sets: [...e.sets.filter((s) => !isWorking(s) || kept.has(s)), ...added] };
    }),
  };
}
