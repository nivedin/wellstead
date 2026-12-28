import type { Exercise, ExerciseKind, SetTag, Unit, WorkoutSet } from '@/db/types';

import { formatDuration, formatWeight, fromDisplayWeight, toDisplayWeight } from './units';

export type SetField = 'weight' | 'reps' | 'time';

/**
 * The fields a set of this exercise has. Bodyweight work has weight only for assistance on a
 * machine, or once a set carries added weight.
 */
export function setFields(
  exercise: Pick<Exercise, 'kind' | 'equipment'>,
  sets: Pick<WorkoutSet, 'weight_kg'>[],
): SetField[] {
  if (exercise.kind === 'duration') return ['time'];
  if (exercise.kind === 'weight_reps' || exercise.equipment === 'machine') return ['weight', 'reps'];
  return sets.some((s) => s.weight_kg != null && s.weight_kg !== 0) ? ['weight', 'reps'] : ['reps'];
}

/**
 * Bodyweight work on a machine that takes weight off, such as Pull-Up (Assisted). Its weight is the
 * help given: typed as a plain number, stored negative.
 */
export function isAssisted(exercise: Pick<Exercise, 'kind' | 'equipment'>): boolean {
  return exercise.kind === 'bodyweight_reps' && exercise.equipment === 'machine';
}

/** A stored weight as its field shows it: an assisted exercise's without the sign its column carries. */
export function weightFieldText(kg: number | null, unit: Unit, assisted: boolean): string {
  if (kg == null) return '';
  return String(toDisplayWeight(assisted ? Math.abs(kg) : kg, unit));
}

/** What a weight field's text stores, in kg: an assisted exercise's is weight taken off, so negative. */
export function weightFromField(text: string, unit: Unit, assisted: boolean): number | null {
  const value = parseNumber(text);
  if (value == null) return null;
  const kg = fromDisplayWeight(value, unit);
  return assisted && kg !== 0 ? -Math.abs(kg) : kg;
}

/** A weight with its sign as it's read: a real minus, not a hyphen. */
export function signedWeight(kg: number, unit: Unit, plus = false): string {
  const weight = formatWeight(Math.abs(kg), unit);
  return kg < 0 ? `−${weight}` : plus ? `+${weight}` : weight;
}

/** Whether the set has anything to show: reps, or a time. */
export function hasValues(set: Pick<WorkoutSet, 'reps' | 'seconds'>, kind: ExerciseKind): boolean {
  return kind === 'duration' ? set.seconds != null : set.reps != null;
}

export const repsWord = (reps: number | null) => (reps === 1 ? 'rep' : 'reps');

/** "80 × 5", "+10 × 8", "−20 × 8", "8 reps", "1:30" */
export function formatSet(
  set: Pick<WorkoutSet, 'weight_kg' | 'reps' | 'seconds'>,
  kind: ExerciseKind,
  unit: Unit,
): string {
  if (kind === 'duration') return set.seconds != null ? formatDuration(set.seconds) : '';
  const reps = set.reps ?? 0;
  if (set.weight_kg == null || set.weight_kg === 0) return kind === 'bodyweight_reps' ? `${reps} ${repsWord(reps)}` : `0 × ${reps}`;
  return `${signedWeight(set.weight_kg, unit, kind === 'bodyweight_reps')} × ${reps}`;
}

/** `formatSet` with the unit after the weight, for where the reader may not know which: "60 kg × 8". */
export function formatSetWithUnit(
  set: Pick<WorkoutSet, 'weight_kg' | 'reps' | 'seconds'>,
  kind: ExerciseKind,
  unit: Unit,
): string {
  const text = formatSet(set, kind, unit);
  // A weight exercise logged with none still reads as a weight: "0 kg × 8".
  return kind === 'weight_reps' || set.weight_kg ? text.replace(' × ', ` ${unit} × `) : text;
}

/** A weight nobody's given yet isn't one of none: a set still to be done says its reps alone. */
const kindToDo = (set: Pick<WorkoutSet, 'weight_kg'>, kind: ExerciseKind): ExerciseKind =>
  kind === 'weight_reps' && set.weight_kg == null ? 'bodyweight_reps' : kind;

/** `formatSet` for a set that's still to be done: "10 reps" with its weight not known yet. */
export const formatToDo: typeof formatSet = (set, kind, unit) => formatSet(set, kindToDo(set, kind), unit);

/** `formatSetWithUnit` for one: "60 kg × 8", "10 reps". */
export const formatToDoWithUnit: typeof formatSet = (set, kind, unit) => formatSetWithUnit(set, kindToDo(set, kind), unit);

/** Labels for a list of sets: warm-ups "W", drop sets "D", failure "F", the rest numbered. */
export function setLabels(sets: { tag: SetTag }[]): string[] {
  let n = 0;
  return sets.map((s) => {
    if (s.tag === 'warmup') return 'W';
    n++;
    if (s.tag === 'drop') return 'D';
    if (s.tag === 'failure') return 'F';
    return String(n);
  });
}

/** "1:30" or "90" → 90 seconds. */
export function parseDuration(text: string): number | null {
  const parts = text.split(':').map((p) => p.trim());
  if (parts.some((p) => p === '' || !/^\d+$/.test(p))) return null;
  return parts.reduce((total, p) => total * 60 + Number(p), 0);
}

/** "22,5" or "22.5" → 22.5 */
export function parseNumber(text: string): number | null {
  const value = Number(text.replace(',', '.'));
  return text.trim() === '' || Number.isNaN(value) ? null : value;
}

export const tagTitles: Record<SetTag, string> = {
  normal: 'Normal',
  warmup: 'Warm-up',
  drop: 'Drop Set',
  failure: 'Failure',
};

/** Superset labels such as A1, A2, B1 keyed by workout/template exercise id. */
export function supersetLabels(exercises: { id: string; superset_id: string | null }[]): Map<string, string> {
  const letters = new Map<string, string>();
  const counts = new Map<string, number>();
  const labels = new Map<string, string>();
  for (const e of exercises) {
    if (!e.superset_id) continue;
    if (!letters.has(e.superset_id)) letters.set(e.superset_id, String.fromCharCode(65 + letters.size));
    const n = (counts.get(e.superset_id) ?? 0) + 1;
    counts.set(e.superset_id, n);
    labels.set(e.id, `${letters.get(e.superset_id)}${n}`);
  }
  return labels;
}
