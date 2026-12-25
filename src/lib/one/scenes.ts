import type { Exercise } from '@/db/types';

import { bodyMuscles, exerciseMuscles, facingWorked, type BodyMuscle, type WorkedMuscle } from '../muscle-progress';
import { STAGE } from './camera';

/** A barbell lift with pictures of its own: the bar carries the set's plates, and logging it does a rep. */
export type Lift = 'bench' | 'row';
/** The body standing, from the side its muscles are on, whole for a leg exercise. */
export type Figure = 'front' | 'back' | 'legs' | 'legsback';
/** What an exercise shows. */
export type Look = Lift | Figure | 'plank';

const own: Record<string, Look> = {
  'Bench Press (Barbell)': 'bench',
  'Bent-Over Row (Barbell)': 'row',
  Plank: 'plank',
};

const legs: BodyMuscle[] = ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'];

export const isLift = (look: Look): look is Lift => look === 'bench' || look === 'row';

/** An exercise without pictures of its own shows the body, its muscles lit. */
export function lookOf(exercise: Pick<Exercise, 'name' | 'muscle'>): Look {
  if (Object.hasOwn(own, exercise.name)) return own[exercise.name];
  const worked = exerciseMuscles(exercise.name, exercise.muscle);
  const behind = facingWorked(worked) > 0;
  if (worked[0] && legs.includes(worked[0].muscle)) return behind ? 'legsback' : 'legs';
  return behind ? 'back' : 'front';
}

/** How brightly each muscle is lit, 0 to 1, in the order of `bodyMuscles`. */
export type Glow = number[];

/** A muscle's glow by its share of the sets of the one that did the most: a helper's half is 0.4, and the least shows. */
export function glowOf(worked: WorkedMuscle[]): Glow {
  const most = Math.max(...worked.map((w) => w.sets), 0);
  return bodyMuscles.map((muscle) => {
    const sets = worked.find((w) => w.muscle === muscle)?.sets ?? 0;
    if (sets === 0) return 0;
    const share = sets / most;
    return share < 0.5 ? 0.2 + 0.4 * share : 0.4 + 1.2 * (share - 0.5);
  });
}

/** One exercise's glow. Work for the whole body lights all of it, evenly. */
export const exerciseGlow = ({ name, muscle }: Pick<Exercise, 'name' | 'muscle'>): Glow =>
  muscle === 'full_body' ? bodyMuscles.map(() => 0.6) : glowOf(exerciseMuscles(name, muscle));

/** Where the stage lies on a screen: its scale, and its left edge and top in the screen's points. */
export type Fit = { k: number; x: number; y: number };

/** The stage between the head and the controls, as drawn: the number's top is a little under the first. */
const TOP = 125;
const FOOT = 654;
/** How far past each side of the stage its pictures go, for a screen it doesn't fill. */
export const BLEED = 40;
/** The smallest the stage is drawn, as a share of the screen's width: a short phone's, whose sides `BLEED` still reaches. */
const LEAST_WIDE = 0.84;

/**
 * Fits the stage under the head, which ends at `top`, and over the controls, which start at `foot`. It's as wide as the
 * screen, or on a short one a little less.
 */
export function fitStage(width: number, top: number, foot: number): Fit {
  const wide = width / STAGE.width;
  const least = Math.min(1, LEAST_WIDE * wide);
  const k = Math.min(wide, Math.max(least, (foot - top) / (FOOT - TOP)));
  return { k, x: (width - STAGE.width * k) / 2, y: top - TOP * k };
}
