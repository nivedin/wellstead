import { getEarlierBest, getExercise } from '@/db/exercises';
import { getExerciseSessions } from '@/db/recommend';
import { getSettings, type Settings } from '@/db/settings';
import type { Db, WorkoutSet } from '@/db/types';
import {
  getActiveWorkout,
  getLastStartBefore,
  getPreviousSets,
  getWorkoutDetail,
  type WorkoutDetail,
} from '@/db/workouts';

import { startOfDay } from './days';
import { endsBreak, suggestTarget, type Suggestion } from './progression';

/** Everything on the page of a workout. The maps are by exercise. */
export type WorkoutPage = {
  workout: WorkoutDetail;
  settings: Settings;
  /** Last time's sets, the best set of all before, and what to try next. */
  previous: Map<string, WorkoutSet[]>;
  earlierBest: Map<string, number | null>;
  targets: Map<string, Suggestion | null>;
};

/** Asks once of every exercise there is. */
async function ofEach<T>({ exercises }: WorkoutDetail, ask: (exerciseId: string) => Promise<T>): Promise<Map<string, T>> {
  const map = new Map<string, T>();
  for (const { exercise_id: id } of exercises) if (!map.has(id)) map.set(id, await ask(id));
  return map;
}

export const getPrevious = (db: Db, workout: WorkoutDetail): Promise<WorkoutPage['previous']> =>
  ofEach(workout, (exerciseId) => getPreviousSets(db, exerciseId, workout.id));

/** For marking a new record. */
export const getEarlierBests = (db: Db, workout: WorkoutDetail): Promise<WorkoutPage['earlierBest']> =>
  ofEach(workout, (exerciseId) => getEarlierBest(db, exerciseId, workout.id));

/** Only while it's running: a finished one has nothing left to try. */
export async function getTargets(
  db: Db,
  workout: WorkoutDetail,
  { training_goal: goal, unit }: Settings,
): Promise<WorkoutPage['targets']> {
  const { id, started_at: started, ended_at: ended } = workout;
  if (ended != null) return new Map();
  const afterBreak = endsBreak(await getLastStartBefore(db, started, id), startOfDay(started));
  return ofEach(workout, async (exerciseId) => {
    const exercise = await getExercise(db, exerciseId);
    if (!exercise) return null;
    const sessions = await getExerciseSessions(db, exerciseId, id);
    return suggestTarget({ sessions, exercise, goal, unit: exercise.unit ?? unit, now: Date.now(), afterBreak });
  });
}

/** All of it for the workout in progress, read before its page is opened so that it opens full. */
export async function readWorkoutPage(db: Db): Promise<WorkoutPage | null> {
  const active = await getActiveWorkout(db);
  const workout = active && (await getWorkoutDetail(db, active.id));
  if (!workout) return null;
  const settings = await getSettings(db);
  const [previous, earlierBest, targets] = await Promise.all([
    getPrevious(db, workout),
    getEarlierBests(db, workout),
    getTargets(db, workout, settings),
  ]);
  return { workout, settings, previous, earlierBest, targets };
}
