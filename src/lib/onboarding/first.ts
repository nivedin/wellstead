import { exerciseLibrary } from '@/db/exercise-library';

import type { Glow } from '../one/scenes';
import type { Shot } from '../tabs/shot';
import { underOf, workGlow } from '../tabs/under';
import { plannedWork } from '../today';
import type { Plan, PlannedTemplate } from './plan';

const muscles = new Map(exerciseLibrary.map(({ name, muscle }) => [name, muscle]));

/** A bar held up with words on it. */
export type Held = Extract<Shot, { kind: 'under' }>;

const workOf = ({ exercises }: PlannedTemplate) =>
  exercises.flatMap((e) => {
    const muscle = muscles.get(e.name);
    return muscle ? [{ name: e.name, muscle, sets: e.sets }] : [];
  });

/** What Today's picture will be of the first workout in a plan, before there's a Today. */
export function firstShot({ templates, schedule }: Plan): Held {
  const first = templates[schedule[0]?.template ?? 0];
  const work = workOf(first);
  const worked = plannedWork(work);
  return { kind: 'under', view: underOf(worked), glow: workGlow(worked, work), load: 'bare', name: first.name };
}

/** The same with nothing trained, for words that aren't a workout's. */
export const plainShot = (name: string): Held => ({ kind: 'under', view: 'front', glow: Array.from({ length: 12 }, () => 0), load: 'bare', name });

/** The workouts seen from behind, where what they're for is. */
const behind = ['Pull Day', 'Leg Day', 'Lower Body'];

/** Whoever does a workout, from the side to see it from, and how lit each muscle is. */
export type Trained = { behind: boolean; glow: Glow };
export function trainedBy(planned: PlannedTemplate): Trained {
  const work = workOf(planned);
  return { behind: behind.includes(planned.name), glow: workGlow(plannedWork(work), work) };
}
