import type { ExerciseKind, SetTag, SetValues, Unit } from '@/db/types';
import type { WorkoutDetail } from '@/db/workouts';

import { usualJump, type Suggestion } from './progression';
import type { Near } from './tabs/near';

/**
 * The shape of the documents below, which is `VERSION` in the watch apps' `Model.kt` and
 * `Model.swift`. The apps are installed apart, so either can be the older one: add a key as
 * optional and neither minds. Raise this only for a change the older app can't read. It then
 * leaves the document alone, and the watch says to update. A document without a version is from
 * before they were numbered.
 */
export const WATCH_VERSION = 1;

/**
 * What the phone and the watch send each other. Each side publishes a whole workout rather than
 * events, so an update can be lost, repeated or late without harm: the newest `updated_at` wins,
 * set by set. Only the phone changes a workout's structure; the watch changes values and checks.
 */
export type WatchSet = {
  id: string;
  tag: SetTag;
  weight_kg: number | null;
  reps: number | null;
  seconds: number | null;
  completed_at: number | null;
  updated_at: number;
  /** This set last time, shown beside it. */
  previous: SetValues | null;
};

export type WatchExercise = {
  id: string;
  exercise_id: string;
  name: string;
  kind: ExerciseKind;
  superset_id: string | null;
  rest_seconds: number;
  /** The unit this exercise is shown in, when it isn't the workout's or the plan's. */
  unit?: Unit | null;
  /** One press of the bezel, in the unit it's shown in. */
  step: number;
  target: Suggestion | null;
  sets: WatchSet[];
};

export type WatchWorkout = {
  v?: number;
  id: string;
  template_id: string | null;
  name: string;
  started_at: number;
  ended_at: number | null;
  discarded?: boolean;
  /**
   * Only an Apple Watch sends it, true on a workout it finished and is saving to Apple Health itself,
   * with its heart rate: the phone then never writes that workout there, so it isn't there twice.
   */
  health_saved?: boolean;
  rest_ends_at: number | null;
  rest_seconds: number | null;
  updated_at: number;
  /** What it's shown in. It comes with the workout because no plan is sent while one runs. */
  unit?: Unit | null;
  exercises: WatchExercise[];
};

/** An exercise the watch can start. Takes ids when a workout starts from it. */
export type WatchPlanExercise = Omit<WatchExercise, 'id' | 'sets'> & {
  sets: Pick<WatchSet, 'tag' | 'weight_kg' | 'reps' | 'seconds' | 'previous'>[];
};

/** A finished workout, which the watch's History shows and can copy. Weights are in kg. */
export type WatchHistoryEntry = {
  id: string;
  template_id: string | null;
  name: string;
  started_at: number;
  ended_at: number;
  volume_kg: number;
  record_count: number;
  /** The part of the body its picture shows. */
  body?: Near;
  exercises: WatchPlanExercise[];
};

/** What the watch can start. */
export type WatchPlan = {
  v?: number;
  /** The day Up Next was picked for. On any other the watch drops its reason, as the widget does. */
  day: number;
  unit: Unit;
  /** The accent behind white text. */
  fill: string;
  /** The accent as text on the watch's black. */
  text: string;
  /** A planned workout has no template. */
  up_next: {
    template_id: string | null;
    reason: string | null;
    planned: { name: string; body?: Near; exercises: WatchPlanExercise[] } | null;
  } | null;
  templates: {
    id: string;
    name: string;
    /** The part of the body its picture shows. */
    body?: Near;
    exercises: WatchPlanExercise[];
  }[];
  /** Newest first. */
  history: WatchHistoryEntry[];
  /** Finished or deleted here, newest first. The watch drops its own copy of these. */
  taken_in: string[];
};

export function watchWorkout(
  workout: WorkoutDetail,
  targets: Map<string, Suggestion | null>,
  previous: Map<string, SetValues>,
  defaultRest: number,
  unit: Unit,
): WatchWorkout {
  return {
    v: WATCH_VERSION,
    unit,
    id: workout.id,
    template_id: workout.template_id,
    name: workout.name,
    started_at: workout.started_at,
    ended_at: workout.ended_at,
    rest_ends_at: workout.rest_ends_at,
    rest_seconds: workout.rest_seconds,
    updated_at: workout.updated_at,
    exercises: workout.exercises.map((entry) => ({
      id: entry.id,
      exercise_id: entry.exercise_id,
      name: entry.exercise.name,
      kind: entry.exercise.kind,
      superset_id: entry.superset_id,
      rest_seconds: entry.rest_seconds ?? entry.exercise.rest_seconds ?? defaultRest,
      unit: entry.exercise.unit,
      step: usualJump(entry.exercise.equipment, entry.exercise.unit ?? unit),
      target: targets.get(entry.exercise_id) ?? null,
      sets: entry.sets.map((s) => ({
        id: s.id,
        tag: s.tag,
        weight_kg: s.weight_kg,
        reps: s.reps,
        seconds: s.seconds,
        completed_at: s.completed_at,
        updated_at: s.updated_at,
        previous: previous.get(s.id) ?? null,
      })),
    })),
  };
}

/**
 * A workout the watch has published, or null for one this app can't read: broken, or written by a
 * newer watch app, which waits where it is until this app is updated.
 */
export function readWatchWorkout(json: string): WatchWorkout | null {
  try {
    const doc: WatchWorkout | null = JSON.parse(json);
    if (typeof doc?.id !== 'string' || !Array.isArray(doc.exercises)) return null;
    return (doc.v ?? WATCH_VERSION) > WATCH_VERSION ? null : doc;
  } catch {
    return null;
  }
}

/**
 * Heart rate a watch measured through one workout, as `[at, bpm]` pairs, oldest first. `at` is ms
 * since the epoch on the watch's clock. Its own document, not a key on the workout: a workout the
 * phone finishes is never published again by the watch, and this needs no merge.
 *
 * It travels twice. While the phone shows the workout it sends `/phone/heart`, a lease the watch
 * answers for `HEART_LEASE` with `/watch/heart/live` messages holding the pairs in `HEART_WINDOW`.
 * When the workout leaves the watch, every pair kept goes as the item `/watch/heart/<workout_id>`.
 */
export type WatchHeart = { v?: number; workout_id: string; samples: [number, number][] };

/** A reading is kept at most this often, unless it's higher than every one kept before it. */
export const HEART_EVERY = 5_000;
/** The live line: the readings in the 2 minutes up to the newest. */
export const HEART_WINDOW = 120_000;
/** How long the watch answers one `/phone/heart`. The phone sends one every `HEART_ASK`. */
export const HEART_LEASE = 45_000;
export const HEART_ASK = 30_000;
/** With no message for this long the phone stops showing the live heart rate: three missed sends. */
export const HEART_STALE = 15_000;
/** The watch stops measuring this long after a workout started, so a forgotten one can't run the sensor for days. */
export const HEART_LONGEST = 6 * 3_600_000;
/** More pairs than this are cut. 6 hours at one every 5 s is 4,320, so it's a guard, never expected. */
export const HEART_MOST = 5_000;

/** Heart rate from the watch, or null for a document this app can't read, which waits for an update. */
export function readWatchHeart(json: string): WatchHeart | null {
  try {
    const doc: WatchHeart | null = JSON.parse(json);
    if (typeof doc?.workout_id !== 'string' || !Array.isArray(doc.samples)) return null;
    return (doc.v ?? WATCH_VERSION) > WATCH_VERSION ? null : doc;
  } catch {
    return null;
  }
}
