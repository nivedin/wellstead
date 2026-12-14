import type { Exercise, Unit, WorkoutSet } from '@/db/types';
import type { WorkoutDetail } from '@/db/workouts';

import { isAssisted } from './set-format';
import { fromDisplayWeight } from './units';
import type { SpokenSet } from './voice-command';

type Entry = WorkoutDetail['exercises'][number];

/**
 * The set a "Log" fills: the first unchecked one after the set checked last, or with none after it, the first
 * unchecked one in the workout. Null when every set is checked.
 */
export function voiceTarget(workout: WorkoutDetail): { entry: Entry; set: WorkoutSet } | null {
  const sets = workout.exercises.flatMap((entry) => entry.sets.map((set) => ({ entry, set })));
  let last = -1;
  sets.forEach(({ set }, i) => {
    if (set.completed_at != null && (last < 0 || set.completed_at >= sets[last].set.completed_at!)) last = i;
  });
  const open = (from: number) => sets.slice(from).find(({ set }) => set.completed_at == null);
  return open(last + 1) ?? open(0) ?? null;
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
  const values: Partial<Pick<WorkoutSet, 'weight_kg' | 'reps'>> = {};
  if (spoken.weight != null) {
    const kg = fromDisplayWeight(spoken.weight, spoken.unit ?? unit);
    values.weight_kg = isAssisted(exercise) ? -kg : kg;
  }
  if (spoken.reps != null) values.reps = spoken.reps;
  return Object.keys(values).length > 0 ? values : null;
}
