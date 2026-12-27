import type { Exercise, ExerciseKind, SetTag, SetValues, Unit } from '@/db/types';
import type { WorkoutDetail } from '@/db/workouts';

import { withoutEquipment } from '../labels';
import { isAssisted, signedWeight, tagTitles } from '../set-format';
import { completedVolume } from '../training';
import { formatDuration, toDisplayWeight } from '../units';

type Tagged = { id: string; tag: SetTag };

/** Which set it is, as it's said: "Set 3 of 4", "Warm-up 1 of 2", "Drop Set". Warm-ups count apart from the rest. */
export function setTitle(sets: Tagged[], set: Tagged): string {
  const { name, of } = placeOf(sets, set);
  return of === null ? name : `${name} of ${of}`;
}

/** The same without how many there are, for the table, which shows them: "Set 3". */
export const setName = (sets: Tagged[], set: Tagged): string => placeOf(sets, set).name;

function placeOf(sets: Tagged[], set: Tagged): { name: string; of: number | null } {
  if (set.tag === 'drop') return { name: tagTitles.drop, of: null };
  const same = sets.filter((s) => (s.tag === 'warmup') === (set.tag === 'warmup'));
  const word = set.tag === 'warmup' ? tagTitles.warmup : 'Set';
  if (set.tag === 'warmup' && same.length === 1) return { name: word, of: null };
  return { name: `${word} ${same.findIndex((s) => s.id === set.id) + 1}`, of: same.length };
}

/** What the main button does: "Log Set 3 of 4", or with a partner straight after and no rest, "Log, Then Pushdown". */
export function logTitle(sets: Tagged[], set: Tagged, straightOnTo?: string): string {
  return straightOnTo === undefined ? `Log ${setTitle(sets, set)}` : `Log, Then ${withoutEquipment(straightOnTo)}`;
}

/** What the big number is: the weight, or for work without one the reps, or a time. */
export type Hero = 'weight' | 'reps' | 'time';

export const heroOf = (kind: ExerciseKind, weighed: boolean): Hero =>
  kind === 'duration' ? 'time' : weighed ? 'weight' : 'reps';

/**
 * The big number's figures and the word beside them. `known` is false where the set has no value and last time had
 * none: the zero is drawn faint, as nothing's been said yet.
 */
export function heroText(
  hero: Hero,
  values: SetValues,
  exercise: Pick<Exercise, 'kind' | 'equipment'>,
  unit: Unit,
): { figures: string; word: string; known: boolean } {
  if (hero === 'time') return { figures: formatDuration(values.seconds ?? 0), word: '', known: values.seconds != null };
  if (hero === 'reps') return { figures: String(values.reps ?? 0), word: repsWord(values.reps), known: values.reps != null };
  const kg = values.weight_kg ?? 0;
  // Weight added to the body or taken off it carries its sign; none of either is a plain zero.
  const figures = signedWeight(kg, unit, kg !== 0 && exercise.kind === 'bodyweight_reps' && !isAssisted(exercise));
  return { figures, word: unit, known: values.weight_kg != null };
}

/** A set as a screen reader says it: "80 kilograms, 8 reps", "1 minute 30 seconds". */
export function spokenValues(values: SetValues, kind: ExerciseKind, unit: Unit): string {
  if (kind === 'duration') return spokenTime(values.seconds ?? 0);
  const reps = `${values.reps ?? 0} ${repsWord(values.reps)}`;
  return values.weight_kg ? `${spokenWeight(values.weight_kg, unit)}, ${reps}` : reps;
}

export const spokenWeight = (kg: number, unit: Unit) =>
  `${kg < 0 ? 'minus ' : ''}${toDisplayWeight(Math.abs(kg), unit)} ${unit === 'kg' ? 'kilograms' : 'pounds'}`;

export function spokenTime(seconds: number): string {
  const [minutes, rest] = [Math.floor(seconds / 60), seconds % 60];
  const said = [minutes > 0 && `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`, (rest > 0 || minutes === 0) && `${rest} ${rest === 1 ? 'second' : 'seconds'}`];
  return said.filter(Boolean).join(' ');
}

export const repsWord = (reps: number | null) => (reps === 1 ? 'rep' : 'reps');

/** A change with its sign, a real minus and no trailing zeros: "+2.5", "−1". */
const signed = (by: number) => `${by > 0 ? '+' : '−'}${Math.abs(by)}`;

/**
 * How a set compares with last time's: its weight, or at the same weight its reps, or its time. Null with no
 * difference, or with nothing entered yet to compare. The weight is compared as it's shown, in its unit.
 */
export function gainOn(
  last: SetValues,
  values: SetValues,
  kind: ExerciseKind,
  unit: Unit,
): { better: boolean; text: string } | null {
  if (kind === 'duration') {
    if (values.seconds == null || last.seconds == null) return null;
    const by = values.seconds - last.seconds;
    return by === 0 ? null : { better: by > 0, text: `${signed(by)} s` };
  }
  if (values.reps == null) return null;
  const shown = (kg: number | null) => toDisplayWeight(kg ?? 0, unit);
  const weight = Math.round((shown(values.weight_kg) - shown(last.weight_kg)) * 100) / 100;
  if (weight !== 0) return { better: weight > 0, text: `${signed(weight)} ${unit}` };
  const reps = values.reps - (last.reps ?? 0);
  return reps === 0 ? null : { better: reps > 0, text: `${signed(reps)} ${repsWord(Math.abs(reps))}` };
}

/** A whole workout, for its last screen: the weight lifted or, with none, how long it took. */
export type Totals = { volumeKg: number; minutes: number; sets: number };

export function totalsOf(workout: Pick<WorkoutDetail, 'started_at' | 'ended_at' | 'exercises'>, now: number): Totals {
  const sets = workout.exercises.flatMap((e) => e.sets).filter((s) => s.completed_at != null);
  return {
    volumeKg: completedVolume(sets),
    minutes: Math.max(1, Math.round(((workout.ended_at ?? now) - workout.started_at) / 60_000)),
    sets: sets.length,
  };
}

/** Whole and with its thousands apart, as a total is read: "6,240". */
export const wholeWeight = (kg: number, unit: Unit) => Math.round(toDisplayWeight(kg, unit)).toLocaleString();

/** A total against the workout before of the same kind, in whole units: "+320 kg". Null with none, or no difference. */
export function totalGain(before: Totals, totals: Totals, unit: Unit): { better: boolean; text: string } | null {
  const whole = (kg: number) => Math.round(toDisplayWeight(kg, unit));
  const by = whole(totals.volumeKg) - whole(before.volumeKg);
  if (by === 0) return null;
  return { better: by > 0, text: `${by > 0 ? '+' : '−'}${Math.abs(by).toLocaleString()} ${unit}` };
}
