import type { Muscle } from '@/db/types';

import { bodyMuscles, facingWorked, workedMuscles, type BodyMuscle } from './muscle-progress';

/** How a workout shows on the lit body: how bright each of `bodyMuscles` is, 0 to 1, and how the body stands. */
export type LitWork = { heats: number[]; back: boolean; whole: boolean };

const belowWaist: BodyMuscle[] = ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'];
/** The faintest a muscle that did anything shows. */
const FAINTEST = 0.25;
/** The share of the work below the waist that brings the legs into the picture: more than the little a row or a deadlift asks of them. */
const LEGS = 0.3;
/** How bright every muscle is for full-body work, which names none. */
const EVENLY = 0.8;

/**
 * The muscle that did the most is brightest, and any other that did something can be seen. Full-body
 * work lights them all; cardio trains no one muscle, so it leaves the body unlit. The picture is of
 * the upper body, or the whole of it when the legs did a good share, or no one muscle did.
 */
export function litWork(exercises: { name: string; muscle: Muscle; sets: number }[]): LitWork {
  const counted = exercises.map(({ name, muscle, sets }) => ({ name, muscle, sets: Math.max(1, sets) }));
  const worked = workedMuscles(counted);
  const everywhere = counted.some((e) => e.muscle === 'full_body') ? EVENLY : 0;
  const most = Math.max(0, ...worked.map((w) => w.sets));
  const total = worked.reduce((sum, w) => sum + w.sets, 0);
  const legs = worked.reduce((sum, w) => sum + (belowWaist.includes(w.muscle) ? w.sets : 0), 0);
  const heats = bodyMuscles.map((muscle) => {
    const sets = worked.find((w) => w.muscle === muscle)?.sets ?? 0;
    return Math.max(everywhere, sets > 0 ? FAINTEST + (1 - FAINTEST) * (sets / most) : 0);
  });
  return {
    heats,
    back: facingWorked(worked) !== 0,
    whole: everywhere > 0 || total === 0 || legs / total >= LEGS,
  };
}
