import type { WorkoutView } from '@/db/settings';
import type { Exercise, SetValues, Unit, WorkoutSet } from '@/db/types';
import { matchPrevious, type WorkoutDetail } from '@/db/workouts';

import { warmupSets } from '../plates';
import { formatSetWithUnit, hasValues, setFields } from '../set-format';
import { setNow, type Now } from './now';
import { filledFrom } from './values';
import { heroOf, heroText, setTitle, spokenValues } from './words';

/** What a set shows as its big number, and what stands behind it: nothing for a clock, which has its own. */
export type Face = { figures: string; word: string; known: boolean };

export type FirstSet = {
  now: Now;
  face: Face;
  /** The set on one line: "80 kg × 8". Null with nothing said yet. */
  text: string | null;
  /** The same, said aloud. */
  spoken: string;
  /** The sets to warm up with before it, lightest first; none where there's no telling, or they're in already. */
  warmups: { weight_kg: number; reps: number }[];
};

/**
 * The set a workout starts with, or null where there's none. `previous` is last time's sets, by exercise. One at a
 * Time shows the big number itself; a table doesn't, so there a weight that isn't known gives way to the reps.
 */
export function firstSet(workout: WorkoutDetail, previous: Map<string, WorkoutSet[]>, unit: Unit, view: WorkoutView): FirstSet | null {
  const now = setNow(workout, null);
  if (!now) return null;
  const { entry, set } = now;
  const { exercise, sets } = entry;
  const own = exercise.unit ?? unit;
  const values = filledFrom(set, matchPrevious(sets, previous.get(entry.exercise_id) ?? []).get(set.id));
  const { face, text } = said(exercise, sets, values, own);
  return {
    now,
    face: view === 'table' && !face.known && values.reps != null ? heroText('reps', values, exercise, own) : face,
    text,
    spoken: `${setTitle(sets, set)}, ${spokenValues(values, exercise.kind, own)}`,
    warmups:
      exercise.kind === 'weight_reps' && !sets.some((s) => s.tag === 'warmup') ? warmupSets(exercise, values.weight_kg, own) : [],
  };
}

/** How a set of an exercise reads: its big number, and all of it on one line. */
export function said(exercise: Exercise, sets: SetValues[], values: SetValues, unit: Unit): { face: Face; text: string | null } {
  const { kind } = exercise;
  const hero = heroOf(kind, setFields(exercise, [...sets, values]).includes('weight'));
  const face = hero === 'time' ? { figures: '', word: '', known: true } : heroText(hero, values, exercise, unit);
  // A weight that isn't known yet isn't one of none.
  const text = values.weight_kg == null && values.reps != null ? `${values.reps} ${values.reps === 1 ? 'rep' : 'reps'}` : formatSetWithUnit(values, kind, unit);
  return { face, text: hasValues(values, kind) ? text : null };
}
