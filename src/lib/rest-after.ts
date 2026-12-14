import type { WorkoutDetail } from '@/db/workouts';

/**
 * The rest after a set of this exercise: its own, the exercise's, or the default. In a superset only the
 * last exercise rests, as the others go straight on to the next.
 */
export function restAfter(workout: WorkoutDetail, entry: WorkoutDetail['exercises'][number], defaultRest: number): number {
  const rest = entry.rest_seconds ?? entry.exercise.rest_seconds ?? defaultRest;
  if (!entry.superset_id) return rest;
  const group = workout.exercises.filter((e) => e.superset_id === entry.superset_id);
  return group.at(-1)?.id === entry.id ? rest : 0;
}
