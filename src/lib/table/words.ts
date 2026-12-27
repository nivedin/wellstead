import type { Exercise, SetValues, Unit } from '@/db/types';

import { nextMultiple, type Entry, type FieldKind } from '../keypad';
import { isOlympic, platesPerSide } from '../plates';
import { OLYMPIC_BAR, usualJump } from '../progression';
import { isAssisted } from '../set-format';
import { fromDisplayWeight, toDisplayWeight } from '../units';
import { filledFrom } from '../one/values';

type Lift = Pick<Exercise, 'name' | 'kind' | 'equipment'>;

/** What a set's keys are typing. */
export type Typing = { field: FieldKind; entry: Entry };

/**
 * The plates on each side for a weight as it's shown, largest first: "25 + 5", or how many of each from five on,
 * "4 × 25 + 10". Empty for the bar alone; null for what a straight bar can't be loaded to, or isn't.
 */
export function platesText(exercise: Pick<Exercise, 'name' | 'equipment'>, weight: number, unit: Unit): string | null {
  if (!isOlympic(exercise)) return null;
  if (Math.abs(weight - OLYMPIC_BAR[unit]) < 1e-6) return '';
  const plates = platesPerSide(exercise, weight, unit);
  if (!plates) return null;
  if (plates.length <= 4) return plates.join(' + ');
  return [...new Set(plates)]
    .map((plate) => {
      const count = plates.filter((p) => p === plate).length;
      return count > 1 ? `${count} × ${plate}` : String(plate);
    })
    .join(' + ');
}

/** A timed set with no time yet starts from this, and none is shorter than a step. */
const FIRST_GOAL = 30;
const LEAST_GOAL = 5;

/** How much − and + change a set's number by: what its equipment moves in, a rep, or 5 seconds. */
export const stepOf = (field: FieldKind, exercise: Pick<Exercise, 'equipment'>, unit: Unit): number =>
  field === 'weight' ? usualJump(exercise.equipment, unit) : field === 'reps' ? 1 : 5;

/** A step up or down from what the set has: to the next multiple of it, so 137.8 lb goes up to 140. Null where it ends. */
export function stepBy(field: FieldKind, values: SetValues, direction: 1 | -1, unit: Unit, exercise: Lift): Partial<SetValues> | null {
  const step = stepOf(field, exercise, unit);
  if (field === 'time') {
    if (values.seconds == null) return direction > 0 ? { seconds: FIRST_GOAL } : null;
    const seconds = Math.max(LEAST_GOAL, nextMultiple(values.seconds, step, direction));
    return seconds === values.seconds ? null : { seconds };
  }
  if (field === 'reps') {
    const reps = Math.max(0, (values.reps ?? 0) + direction);
    return reps === (values.reps ?? 0) ? null : { reps };
  }
  // A machine's help is typed and stepped as a plain number, and stored below zero.
  const assisted = isAssisted(exercise);
  const shown = toDisplayWeight(values.weight_kg ?? 0, unit) * (assisted ? -1 : 1);
  const next = nextMultiple(shown, step, direction);
  // Weight added to the body goes on down into help.
  const least = exercise.kind === 'bodyweight_reps' && !assisted ? -Infinity : 0;
  const weight = Math.round(Math.max(least, next) * 100) / 100;
  if (weight === shown) return null;
  return { weight_kg: fromDisplayWeight(weight, unit) * (assisted && weight !== 0 ? -1 : 1) };
}

/** What a set would log now: its own values with what's being changed, and last time's where it has none. */
export const valuesOf = (set: SetValues, patch: Partial<SetValues>, match: SetValues | undefined): SetValues =>
  filledFrom({ weight_kg: set.weight_kg, reps: set.reps, seconds: set.seconds, ...patch }, match);
