import type { CardTap } from '../lib/workout-card';

import type { Db, SetValues } from './types';
import { endRest, getPreviousSets, getRest, getWorkoutDetail, logSpokenSet, matchPrevious, moveRest } from './workouts';

/**
 * Writes down a tap on the Lock Screen's card, as of when it was made. One that's written down already, or came too late,
 * changes nothing: the phone may hand a tap over twice, when it was shut in between. A timed set's start is the stopwatch's
 * to keep, so for that it's only whether there's still that set to do.
 */
export async function applyCardTap(db: Db, tap: CardTap): Promise<boolean> {
  const workout = await getWorkoutDetail(db, tap.workout);
  if (!workout || workout.ended_at != null) return false;

  switch (tap.kind) {
    case 'log':
    case 'hold':
    case 'stop': {
      const entry = workout.exercises.find((e) => e.sets.some((s) => s.id === tap.set));
      const set = entry?.sets.find((s) => s.id === tap.set);
      if (!entry || !set || set.completed_at != null) return false;
      if (tap.kind === 'hold') return true;
      const last = matchPrevious(entry.sets, await getPreviousSets(db, entry.exercise_id, workout.id)).get(set.id);
      const fill: SetValues = { weight_kg: last?.weight_kg ?? null, reps: last?.reps ?? null, seconds: last?.seconds ?? null };
      await logSpokenSet(db, {
        workoutId: workout.id,
        setId: set.id,
        values: tap.seconds === undefined ? {} : { seconds: tap.seconds },
        fill,
        kind: entry.exercise.kind,
        restSeconds: tap.to === undefined ? 0 : (tap.to - tap.at) / 1000,
        at: tap.at,
      });
      return true;
    }

    case 'more':
      if (tap.to !== undefined) await moveRest(db, workout.id, tap.to);
      return true;

    case 'skip': {
      const { ends_at, seconds } = await getRest(db, workout.id);
      // Not one begun since.
      if (ends_at != null && ends_at - (seconds ?? 0) * 1000 <= tap.at) await endRest(db, workout.id);
      return true;
    }
  }
}
