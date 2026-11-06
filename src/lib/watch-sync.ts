import type { ExerciseKind, SetTag, SetValues, Unit } from '@/db/types';
import type { WorkoutDetail } from '@/db/workouts';

import { usualJump, type Suggestion } from './progression';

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
  /** One press of the bezel, in the display unit. */
  step: number;
  target: Suggestion | null;
  sets: WatchSet[];
};

export type WatchWorkout = {
  id: string;
  template_id: string | null;
  name: string;
  started_at: number;
  ended_at: number | null;
  discarded?: boolean;
  rest_ends_at: number | null;
  rest_seconds: number | null;
  updated_at: number;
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
  exercises: WatchPlanExercise[];
};

/** What the watch can start. */
export type WatchPlan = {
  unit: Unit;
  /** The accent behind white text. */
  fill: string;
  /** The accent as text on the watch's black. */
  text: string;
  /** A planned workout has no template. */
  up_next: {
    template_id: string | null;
    reason: string | null;
    planned: { name: string; exercises: WatchPlanExercise[] } | null;
  } | null;
  templates: {
    id: string;
    name: string;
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
      step: usualJump(entry.exercise.equipment, unit),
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
