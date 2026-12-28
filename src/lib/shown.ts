import type { Exercise } from '@/db/types';

import { bodyMuscles, exerciseMuscles, facingWorked, type BodyMuscle } from './muscle-progress';
import { exerciseGlow, type Glow } from './one/scenes';
import type { ExerciseWork } from './recommend';
import type { barLoad } from './streak';
import { workGlow } from './tabs/under';
import { plannedWork } from './today';

/**
 * A picture for outside the app, where the app can't draw: on a widget, the workout's card or a notification.
 * `src/components/widgets/pictures.ts` draws it, and the phone reads it by its name.
 */
export type Shown =
  /** Someone standing, what a workout or a lift trains lit, seen from the side most of it is on. */
  | { of: 'body'; behind: boolean; glow: Glow }
  /** The same in greys, as iOS shows the Lock Screen. */
  | { of: 'grey'; behind: boolean; glow: Glow }
  /** Someone resting, what's still recovering lit. */
  | { of: 'seat'; glow: Glow }
  /** Someone standing, all of them lit or none, for the day's protein. */
  | { of: 'stand'; lit: boolean }
  /** The streak's bar. */
  | { of: 'bar'; load: ReturnType<typeof barLoad> }
  /** A day of the week. */
  | { of: 'day'; plate: Plate; today: boolean };

export type Plate = 'done' | 'open' | 'rest';

/** What a lift asks: "Bench Press", "80 kg × 5". */
export type Lift = { name: string; load: string };

/** What a notification opens to: at the left the lifts to come, or a number, and at the right what it's about. */
export type Note =
  | { of: 'lifts'; lifts: Lift[]; body: Shown }
  | { of: 'number'; number: string; under: string; beside: Extract<Shown, { of: 'bar' }> | { of: 'figure' | 'bottle'; share: number } };

/** One that's drawn, as the phone's told of it: its file, empty until there is one, and how far down it to start. */
export type Drawn = { name: string; from: number };

/** How far down someone's body each of the lower muscles is looked for: a share of the picture's height. */
const down: Partial<Record<BodyMuscle, number>> = {
  abs: 0.1,
  quads: 0.29,
  hamstrings: 0.29,
  glutes: 0.25,
  adductors: 0.29,
  calves: 0.5,
};

/** Where to start a picture that has no room for all of someone, for what's lit to be in it. */
export function startOf(shown: Shown): number {
  if (shown.of !== 'body') return 0;
  const lit = shown.glow.reduce((sum, v) => sum + v, 0);
  if (lit === 0) return 0;
  const from = shown.glow.reduce((sum, v, i) => sum + v * (down[bodyMuscles[i]] ?? 0), 0) / lit;
  return Math.round(from * 100) / 100;
}

/** A workout's body, by what all of it trains. */
export function workoutShown(exercises: ExerciseWork[]): Shown {
  const worked = plannedWork(exercises);
  return { of: 'body', behind: facingWorked(worked) > 0, glow: workGlow(worked, exercises) };
}

/** A lift's own. */
export const liftShown = (exercise: Pick<Exercise, 'name' | 'muscle'>): Shown => ({
  of: 'body',
  behind: facingWorked(exerciseMuscles(exercise.name, exercise.muscle)) > 0,
  glow: exerciseGlow(exercise),
});
