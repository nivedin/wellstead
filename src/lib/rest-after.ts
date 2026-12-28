import type { WorkoutDetail } from '@/db/workouts';

import { setAfter, type Now } from './one/now';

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

/**
 * The rest that starts once this set is logged. After a planned workout's last set there's nothing to rest for. After one
 * added since the workout began there may well be another, so it has its rest.
 */
export function restOnceLogged(workout: WorkoutDetail, now: Now, defaultRest: number): number {
  const planned = now.set.created_at <= workout.created_at;
  return planned && setAfter(workout, now) === null ? 0 : restAfter(workout, now.entry, defaultRest);
}
