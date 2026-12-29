import type { Unit, WorkoutSet } from '@/db/types';
import { matchPrevious, type WorkoutDetail } from '@/db/workouts';

import { warmupSets } from '../plates';
import { formatToDoWithUnit, hasValues } from '../set-format';
import { setNow, type Now } from './now';
import { filledFrom } from './values';
import { setTitle, spokenValues } from './words';

export type FirstSet = {
  now: Now;
  /** The set on one line: "80 kg × 8". Null with nothing said yet. */
  text: string | null;
  /** The same, said aloud. */
  spoken: string;
  /** The sets to warm up with before it, lightest first; none where there's no telling, or they're in already. */
  warmups: { weight_kg: number; reps: number }[];
};

/** The set a workout starts with, or null where there's none. `previous` is last time's sets, by exercise. */
export function firstSet(workout: WorkoutDetail, previous: Map<string, WorkoutSet[]>, unit: Unit): FirstSet | null {
  const now = setNow(workout, null);
  if (!now) return null;
  const { entry, set } = now;
  const { exercise, sets } = entry;
  const own = exercise.unit ?? unit;
  const values = filledFrom(set, matchPrevious(sets, previous.get(entry.exercise_id) ?? []).get(set.id));
  return {
    now,
    text: hasValues(values, exercise.kind) ? formatToDoWithUnit(values, exercise.kind, own) : null,
    spoken: `${setTitle(sets, set)}, ${spokenValues(values, exercise.kind, own)}`,
    warmups:
      exercise.kind === 'weight_reps' && !sets.some((s) => s.tag === 'warmup') ? warmupSets(exercise, values.weight_kg, own) : [],
  };
}
