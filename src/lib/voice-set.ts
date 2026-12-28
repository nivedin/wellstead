import type { Exercise, Unit, WorkoutSet } from '@/db/types';
import type { WorkoutDetail } from '@/db/workouts';

import { isAssisted } from './set-format';
import { fromDisplayWeight } from './units';
import type { SpokenSet } from './voice-command';

type Entry = WorkoutDetail['exercises'][number];

/** The exercise moved to, by voice or on the page, and when: it's the one worked on until a set is checked after that. */
export type Focus = { entryId: string; at: number };

/** The set checked last in the workout, and its exercise; null before any is. */
export function lastChecked(workout: WorkoutDetail): { entry: Entry; set: WorkoutSet } | null {
  let last: { entry: Entry; set: WorkoutSet } | null = null;
  for (const entry of workout.exercises) {
    for (const set of entry.sets) {
      if (set.completed_at != null && (!last || set.completed_at >= last.set.completed_at!)) last = { entry, set };
    }
  }
  return last;
}

/** The exercise moved to since a set was last checked, if any was. */
function movedTo(workout: WorkoutDetail, focus: Focus | null): Entry | undefined {
  const last = lastChecked(workout);
  if (!focus || (last && focus.at < last.set.completed_at!)) return undefined;
  return workout.exercises.find((e) => e.id === focus.entryId);
}

/**
 * The exercise voice works on: the one moved to, until a set is checked after; else the one a set was checked in
 * last; before any, the first with a set to do.
 */
export function voiceEntry(workout: WorkoutDetail, focus: Focus | null): Entry | null {
  const entry = movedTo(workout, focus) ?? lastChecked(workout)?.entry;
  if (entry) return entry;
  return workout.exercises.find((e) => e.sets.some(open)) ?? workout.exercises[0] ?? null;
}

const open = (set: WorkoutSet) => set.completed_at == null;

/**
 * The set a "Log" fills: the exercise's first unchecked set, or null when it has none and one is to be added.
 * Sets of the same exercise follow each other until "Next exercise"; a superset goes round its exercises, from
 * the one after the exercise checked last.
 */
export function voiceSet(workout: WorkoutDetail, focus: Focus | null): { entry: Entry; set: WorkoutSet | null } | null {
  const entry = voiceEntry(workout, focus);
  if (!entry) return null;
  const group = entry.superset_id ? workout.exercises.filter((e) => e.superset_id === entry.superset_id) : [entry];
  // Moved to, or nothing checked in it yet: the round starts with it.
  const done = lastChecked(workout)?.entry.id === entry.id && !movedTo(workout, focus);
  const from = done && group.length > 1 ? 1 : 0;
  const at = group.findIndex((e) => e.id === entry.id);
  const round = group.map((_, i) => group[(at + from + i) % group.length]);
  for (const e of round) {
    const set = e.sets.find(open);
    if (set) return { entry: e, set };
  }
  return { entry: round[0], set: null };
}

/** The exercise after this one, or after its superset; null after the last. */
export function nextEntry(workout: WorkoutDetail, entry: Entry): Entry | null {
  const at = workout.exercises.findIndex((e) => e.id === entry.id);
  const after = workout.exercises.slice(at + 1);
  return (entry.superset_id ? after.find((e) => e.superset_id !== entry.superset_id) : after[0]) ?? null;
}

/**
 * What a spoken set puts in a set of this exercise: a time for one that's timed, else the weight and reps
 * said. The weight is in the unit said, or the exercise's own; an assisted exercise's is the help, stored
 * below zero. Null when nothing said fits the exercise.
 */
export function spokenValues(
  spoken: SpokenSet,
  exercise: Pick<Exercise, 'kind' | 'equipment'>,
  unit: Unit,
): Partial<Pick<WorkoutSet, 'weight_kg' | 'reps' | 'seconds'>> | null {
  if (exercise.kind === 'duration') return spoken.seconds != null ? { seconds: spoken.seconds } : null;
  // "Log 40" is a weight on a bar, and reps with nothing but the body.
  if (exercise.kind === 'bodyweight_reps' && !isAssisted(exercise) && spoken.unit == null && spoken.reps == null) {
    return spoken.weight != null && Number.isInteger(spoken.weight) ? { reps: spoken.weight } : null;
  }
  const values: Partial<Pick<WorkoutSet, 'weight_kg' | 'reps'>> = {};
  if (spoken.weight != null) {
    const kg = fromDisplayWeight(spoken.weight, spoken.unit ?? unit);
    values.weight_kg = isAssisted(exercise) ? -kg : kg;
  }
  if (spoken.reps != null) values.reps = spoken.reps;
  return Object.keys(values).length > 0 ? values : null;
}
