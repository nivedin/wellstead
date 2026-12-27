import { facingWorked } from '../muscle-progress';
import type { Glow } from '../one/scenes';
import type { ExerciseWork } from '../recommend';
import { plannedWork } from '../today';
import type { Framing } from './turntable';
import { partOf, workGlow, type Part } from './under';

/** How the body on Workout stands for a workout: which way it's turned, in radians, where the camera is, and how lit each muscle is. */
export type Stand = { facing: number; framing: Framing; glow: Glow };

/** What's worked is what's seen: from the head to the hips, from the hips down, or all of it. */
const framings: Record<Part, Framing> = {
  upper: { up: 0, closer: 1.06, hips: false },
  legs: { up: -0.6, closer: 1.06, hips: true },
  whole: { up: -0.2, closer: 0.78, hips: false },
};

export function standOf(exercises: ExerciseWork[]): Stand {
  const worked = plannedWork(exercises);
  return {
    facing: facingWorked(worked),
    framing: framings[worked.length > 0 ? partOf(worked) : 'whole'],
    glow: workGlow(worked, exercises),
  };
}
