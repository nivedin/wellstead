import type { WorkoutSet } from '@/db/types';
import type { WorkoutDetail } from '@/db/workouts';

import { type Focus, nextEntry, voiceSet } from '../voice-set';

export type Entry = WorkoutDetail['exercises'][number];
/** A set to do, and its exercise. */
export type Now = { entry: Entry; set: WorkoutSet };

const open = (set: WorkoutSet) => set.completed_at == null;

/**
 * The set to do now, or null once every set is checked. It's the one voice would log, and where voice would add a set
 * to an exercise that's done, the next exercise along with one to do, then any passed over before it.
 */
export function setNow(workout: WorkoutDetail, focus: Focus | null): Now | null {
  const found = voiceSet(workout, focus);
  if (!found) return null;
  if (found.set) return { entry: found.entry, set: found.set };
  const next = nextEntry(workout, found.entry);
  const at = next ? workout.exercises.indexOf(next) : 0;
  for (const entry of [...workout.exercises.slice(at), ...workout.exercises.slice(0, at)]) {
    const set = entry.sets.find(open);
    if (set) return { entry, set };
  }
  return null;
}

/** The set that comes up once this one is checked, or null after the last. */
export function setAfter(workout: WorkoutDetail, { entry, set }: Now): Now | null {
  const exercises = workout.exercises.map((e) =>
    e.id !== entry.id
      ? e
      : { ...e, sets: e.sets.map((s) => (s.id === set.id ? { ...s, completed_at: Number.MAX_SAFE_INTEGER } : s)) },
  );
  return setNow({ ...workout, exercises }, null);
}

/** The exercises done in turn with this one, itself among them: one alone outside a superset. */
export const groupOf = (workout: WorkoutDetail, entry: Entry): Entry[] =>
  entry.superset_id ? workout.exercises.filter((e) => e.superset_id === entry.superset_id) : [entry];
