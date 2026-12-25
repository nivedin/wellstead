import type { Exercise, SetValues, Unit } from '@/db/types';

import { entryText, startEntry, stepEntry, type FieldKind } from '../keypad';
import { platesPerSide } from '../plates';
import { OLYMPIC_BAR } from '../progression';
import { isAssisted, parseDuration, parseNumber, weightFieldText, weightFromField } from '../set-format';
import { formatDuration } from '../units';
import { repsWord } from './words';

type Kind = Pick<Exercise, 'kind' | 'equipment'>;

/** What a set logs: its own values, and last time's where it has none. */
export const filledFrom = (own: SetValues, previous: SetValues | undefined): SetValues => ({
  weight_kg: own.weight_kg ?? previous?.weight_kg ?? null,
  reps: own.reps ?? previous?.reps ?? null,
  seconds: own.seconds ?? previous?.seconds ?? null,
});

/** One value as the keypad types it. */
export function typedText(field: FieldKind, values: SetValues, unit: Unit, exercise: Kind): string {
  if (field === 'weight') return weightFieldText(values.weight_kg, unit, isAssisted(exercise));
  if (field === 'reps') return values.reps == null ? '' : String(values.reps);
  return values.seconds == null ? '' : formatDuration(values.seconds);
}

/** What typing puts in the set. Nothing typed is no value of its own. */
export function typedValue(field: FieldKind, text: string, unit: Unit, exercise: Kind): Partial<SetValues> {
  if (field === 'weight') return { weight_kg: weightFromField(text, unit, isAssisted(exercise)) };
  if (field === 'time') return { seconds: parseDuration(text) };
  const reps = parseNumber(text);
  return { reps: reps == null ? null : Math.round(reps) };
}

/** A step up or down from what the set has: to the next 2.5 kg or 5 lb, by one rep, or to the next 5 seconds. */
export function stepped(field: FieldKind, values: SetValues, direction: 1 | -1, unit: Unit, exercise: Kind): Partial<SetValues> {
  // Weight added to the body goes on down into help; what a machine takes off it only comes to none.
  const signed = exercise.kind === 'bodyweight_reps' && !isAssisted(exercise);
  const entry = stepEntry(field, startEntry(field, typedText(field, values, unit, exercise)), '', direction, unit, signed);
  return typedValue(field, entryText(field, entry.text), unit, exercise);
}

/** One value with its word, as the sheet of sets shows it: "80 kg", "8 reps", "1:30". */
export function fieldText(field: FieldKind, values: SetValues, unit: Unit, exercise: Kind): string {
  const text = typedText(field, values, unit, exercise) || (field === 'time' ? '0:00' : '0');
  if (field === 'time') return text;
  if (field === 'reps') return `${text} ${repsWord(values.reps)}`;
  const help = isAssisted(exercise) && values.weight_kg ? '−' : '';
  return `${help}${text.replace('-', '−')} ${unit}`;
}

/** The plates to draw on each side for a weight as it's shown: those that make it, or the most that stay under it. */
export function platesShown(exercise: Pick<Exercise, 'name' | 'equipment'>, weight: number, unit: Unit): number[] {
  const bar = OLYMPIC_BAR[unit];
  const pair = unit === 'kg' ? 2.5 : 5;
  const makes = bar + Math.floor((weight - bar) / pair + 1e-6) * pair;
  return platesPerSide(exercise, makes, unit) ?? [];
}
