import type { Exercise, Unit } from '../db/types';

import type { PastedExercise, PastedProgram, PastedSet } from './ai-protocol';
import { formatWeight } from './units';

/** A program Claude copied, from text or a photo, in the words its screens show. */

/** The exercise's name alone in a line as written, to search by: "Row" of "2. Row 4x8". */
export function writtenName(line: string): string {
  const name = line
    .replace(/^\s*(?:\d+|[a-z]\d+)[.):]\s*/i, '')
    .replace(/[\s,:(–-]*\b\d+\s*(?:x|×|\*|by\b|sets?\b|reps?\b).*$/i, '')
    .trim();
  return name || line;
}

const setCount = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'}`;

/** What to check on a matched exercise: a load given as a percentage, or what Claude guessed. */
export function checkNote(e: PastedExercise): string | null {
  const percent = e.sets.find((set) => set.percent != null && set.weight_kg == null)?.percent;
  const parts = [percent != null ? `${percent}% · no weight` : null, e.doubt].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** What else was copied: warm-ups, its place in a superset, and its note. */
export function detail(e: PastedExercise, label: string | undefined): string | null {
  const warmups = e.sets.filter((set) => set.tag === 'warmup').length;
  const parts = [
    warmups > 0 ? `${warmups} warm-up${warmups > 1 ? 's' : ''}` : null,
    label ? `Superset ${label}` : null,
    e.note,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** The working sets: "4 × 6–8", "3 × 30 s", "5 × 5 · 100 kg", or each set's reps when they differ: "12, 10, 8". Without the weight where that's said apart. */
export function dose(e: PastedExercise, exercise: Pick<Exercise, 'kind'> | null, unit: Unit, weights = true): string {
  const sets = e.sets.filter((set) => set.tag !== 'warmup');
  if (sets.length === 0) return setCount(e.sets.length);
  const timed = exercise ? exercise.kind === 'duration' : sets.every((set) => set.seconds != null && set.reps == null);
  const amount = (set: PastedSet) =>
    timed
      ? set.seconds != null
        ? `${set.seconds} s`
        : null
      : set.reps != null
        ? `${set.reps}${set.reps_high != null ? `–${set.reps_high}` : ''}`
        : null;
  const weighed = weights && (!exercise || exercise.kind === 'weight_reps');
  const weight = (set: PastedSet) => (weighed && set.weight_kg != null ? `${formatWeight(set.weight_kg, unit)} ${unit}` : null);
  const first = sets[0];
  const alike = sets.every((set) => amount(set) === amount(first) && weight(set) === weight(first));
  if (!alike) return sets.map((set) => amount(set) ?? '–').join(', ');
  const each = amount(first);
  const base = each ? `${sets.length} × ${each}` : setCount(sets.length);
  return weight(first) ? `${base} · ${weight(first)}` : base;
}

/** A copied program as its screen shows it, each exercise by the name it's matched to: what a report sends. */
export function shownCopied(program: PastedProgram, chosen: (Exercise | null)[][]) {
  return {
    ...program,
    workouts: program.workouts.map((w, i) => ({
      ...w,
      exercises: w.exercises.map((e, j) => ({ ...e, exercise: chosen[i][j]?.name ?? null })),
    })),
  };
}
