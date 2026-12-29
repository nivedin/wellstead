import { exerciseLibrary } from '@/db/exercise-library';

import type { Glow } from '../one/scenes';
import { nearOf, type Near } from '../tabs/near';
import { underOf, workGlow, type Under } from '../tabs/under';
import { plannedWork } from '../today';
import type { Plan, PlannedTemplate } from './plan';

const muscles = new Map(exerciseLibrary.map(({ name, muscle }) => [name, muscle]));

/** Words on a bar that someone holds up, and the part of them Today comes up close to. */
export type Held = { name: string; view: Under; near: Near; glow: Glow };

const workOf = ({ exercises }: PlannedTemplate) =>
  exercises.flatMap((e) => {
    const muscle = muscles.get(e.name);
    return muscle ? [{ name: e.name, muscle, sets: e.sets }] : [];
  });

/** The first workout in a plan, held up. */
export function firstShot({ templates, schedule }: Plan): Held {
  const first = templates[schedule[0]?.template ?? 0];
  const work = workOf(first);
  const worked = plannedWork(work);
  return { name: first.name, view: underOf(worked), near: nearOf(worked), glow: workGlow(worked, work) };
}

/** The same with nothing trained, for words that aren't a workout's. */
export const plainShot = (name: string): Held => ({ name, view: 'front', near: 'whole', glow: Array.from({ length: 12 }, () => 0) });

/** The workouts seen from behind, where what they're for is. */
const behind = ['Pull Day', 'Leg Day', 'Lower Body'];

/** Whoever does a workout, from the side to see it from, and how lit each muscle is. */
export type Trained = { behind: boolean; glow: Glow };
export function trainedBy(planned: PlannedTemplate): Trained {
  const work = workOf(planned);
  return { behind: behind.includes(planned.name), glow: workGlow(plannedWork(work), work) };
}
