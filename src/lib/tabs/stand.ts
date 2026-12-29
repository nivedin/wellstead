import { facingWorked, type WorkedMuscle } from '../muscle-progress';
import type { Glow } from '../one/scenes';
import type { ExerciseWork } from '../recommend';
import { plannedWork } from '../today';
import type { Framing } from './turntable';
import { partOf, workGlow, type Part } from './under';

/** How the body on Workout stands for a workout: which way it's turned, in radians, where the camera is, and how lit each muscle is. */
export type Stand = { facing: number; framing: Framing; glow: Glow };

/** What's worked is what's seen: from the head to the hips, from the hips down, or all of it. */
type Framings = Record<Part, Framing>;
const picking: Framings = {
  upper: { up: 0, closer: 1.06, hips: false },
  legs: { up: -0.6, closer: 1.06, hips: true },
  whole: { up: -0.2, closer: 0.78, hips: false },
};
/** The same on a finished workout's page, which is closer up, and while a set of it is read, when its head is out of the number's way. */
export const past: Framings = {
  upper: { up: 0, closer: 1, hips: false },
  legs: { up: -0.62, closer: 1, hips: true },
  whole: { up: -0.36, closer: 0.62, hips: false },
};
export const reading: Framings = { ...past, upper: { ...past.upper, up: 0.062 } };
/** The same with only a name over it: seen whole, its head stays clear of that. */
export const named: Framings = { ...past, whole: { up: -0.3, closer: 0.6, hips: false } };

export const framingFor = (worked: WorkedMuscle[], framings: Framings) => framings[worked.length > 0 ? partOf(worked) : 'whole'];

export function standOf(exercises: ExerciseWork[], framings = picking): Stand {
  const worked = plannedWork(exercises);
  return { facing: facingWorked(worked), framing: framingFor(worked, framings), glow: workGlow(worked, exercises) };
}
