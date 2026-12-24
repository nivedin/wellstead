import type { ExerciseKind, SetValues, Unit } from '@/db/types';

import { setScore } from './progress';
import { formatDuration, toDisplayWeight } from './units';

/** `better` is null where there's nothing to beat, or nothing changed. */
export type SetChange = { text: string; better: boolean | null };

const signed = (n: number, what: string) => `${n > 0 ? '+' : '−'}${what}`;
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * What a best set did against the one before it: "+2.5 kg", "+1 rep", "+2.5 kg · −2 reps", "+0:15".
 * Weights are compared as they're shown, so a change the unit rounds away isn't one.
 */
export function setChange(set: SetValues, before: SetValues | null, kind: ExerciseKind, unit: Unit): SetChange {
  if (!before) return { text: 'First time', better: null };
  const parts: string[] = [];
  if (kind === 'duration') {
    const seconds = (set.seconds ?? 0) - (before.seconds ?? 0);
    if (seconds !== 0) parts.push(signed(seconds, formatDuration(Math.abs(seconds))));
  } else {
    const weight = round(toDisplayWeight(set.weight_kg ?? 0, unit) - toDisplayWeight(before.weight_kg ?? 0, unit));
    const reps = (set.reps ?? 0) - (before.reps ?? 0);
    if (weight !== 0) parts.push(signed(weight, `${Math.abs(weight)} ${unit}`));
    if (reps !== 0) parts.push(signed(reps, `${Math.abs(reps)} ${Math.abs(reps) === 1 ? 'rep' : 'reps'}`));
  }
  if (parts.length === 0) return { text: 'Same as last time', better: null };
  const score = (values: SetValues) => setScore({ ...values, tag: 'normal' }, kind);
  return { text: parts.join(' · '), better: score(set) > score(before) };
}

/** What a workout's work is measured in: weight lifted, or without any, reps, or without those, time. */
export type WorkMeasure = 'volume' | 'reps' | 'seconds';
export type Work = Record<WorkMeasure, number>;

export const workMeasure = (work: Work): WorkMeasure => (work.volume > 0 ? 'volume' : work.reps > 0 ? 'reps' : 'seconds');

/** Work as it's read: "6,840 kg", "120 reps", "12:30". Volume is in kg, as stored. */
export function workText(value: number, measure: WorkMeasure, unit: Unit): string {
  if (measure === 'seconds') return formatDuration(value);
  if (measure === 'reps') return `${value.toLocaleString()} ${value === 1 ? 'rep' : 'reps'}`;
  return `${Math.round(toDisplayWeight(value, unit)).toLocaleString()} ${unit}`;
}

/** What a workout came to against the one before it: "+320 kg", "−12 reps". */
export function workChange(value: number, before: number, measure: WorkMeasure, unit: Unit): SetChange {
  const text = workText(Math.abs(value - before), measure, unit);
  // Compared as it's shown: a difference rounded away isn't one.
  if (text === workText(0, measure, unit)) return { text: 'Same as last time', better: null };
  return { text: signed(value - before, text), better: value > before };
}
