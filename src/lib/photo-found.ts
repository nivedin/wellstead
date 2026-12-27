import type { Exercise, Unit } from '../db/types';

import type { PastedProgram } from './ai-protocol';
import { withoutEquipment } from './labels';
import { readOtherwise, type PhotoExercise, type PhotoProgram } from './photo-protocol';
import { formatWeight } from './units';

/** What Claude read in a photo, and the library it matched it against. */
export type Found = { program: PhotoProgram; library: Exercise[] };

/** An exercise in it: which workout, and its place there. */
export type Place = `${number}-${number}`;
export const place = (workout: number, exercise: number): Place => `${workout}-${exercise}`;

/** What's been settled by hand: doubts read the other way, and exercises chosen. */
export type Choices = { other: Place[]; picked: Partial<Record<Place, Exercise>> };

/** One exercise as it stands: how it's read now, and which exercise it is; null while that's still to choose. */
export type FoundExercise = { read: PhotoExercise; exercise: Exercise | null };

/** Every workout's exercises as they stand. */
export function settle({ program, library }: Found, { other, picked }: Choices): FoundExercise[][] {
  return program.workouts.map((workout, w) =>
    workout.exercises.map((e, i) => {
      const at = place(w, i);
      const read = other.includes(at) ? readOtherwise(e) : e;
      return { read, exercise: picked[at] ?? (read.exercise === null ? null : library[read.exercise]) };
    }),
  );
}

/** The program to save: what was read, as it stands. */
export const settled = (program: PhotoProgram, workouts: FoundExercise[][]): PastedProgram => ({
  ...program,
  workouts: program.workouts.map(({ name }, w) => ({ name, exercises: workouts[w].map((e) => e.read) })),
});

/** How many exercises are still to choose. */
export const missingIn = (exercises: FoundExercise[]) => exercises.filter((e) => e.exercise === null).length;

/** The rest every exercise of a workout has, when it's written and the same; said once, by its name. */
export function sharedRest(exercises: FoundExercise[]): number | null {
  const [first] = exercises;
  const rest = first?.read.rest_seconds ?? null;
  return exercises.every((e) => e.read.rest_seconds === rest) ? rest : null;
}

/** What a doubt is between, as first read and otherwise: "8 reps" or "6 reps". Null when there's none. */
export function doubtWords(e: PhotoExercise, library: Exercise[], unit: Unit): [string, string] | null {
  const { unsure } = e;
  if (!unsure) return null;
  const working = e.sets.filter((s) => s.tag !== 'warmup');
  const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
  switch (unsure.what) {
    case 'sets':
      return [count(working.length, 'set'), count(unsure.other, 'set')];
    case 'reps':
      return working[0]?.reps == null ? null : [count(working[0].reps, 'rep'), count(unsure.other, 'rep')];
    case 'weight':
      return working[0]?.weight_kg == null
        ? null
        : [`${formatWeight(working[0].weight_kg, unit)} ${unit}`, `${formatWeight(unsure.other, unit)} ${unit}`];
    case 'exercise': {
      const [first, other] = [e.exercise === null ? undefined : library[e.exercise], library[unsure.other]];
      if (!first || !other) return null;
      const [a, b] = [withoutEquipment(first.name), withoutEquipment(other.name)];
      return a === b ? [first.name, other.name] : [a, b];
    }
  }
}
