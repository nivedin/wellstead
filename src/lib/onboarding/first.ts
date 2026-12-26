import { exerciseLibrary } from '@/db/exercise-library';

import type { Shot } from '../tabs/shot';
import { underOf, workGlow } from '../tabs/under';
import { plannedWork } from '../today';
import type { Plan } from './plan';

const muscles = new Map(exerciseLibrary.map(({ name, muscle }) => [name, muscle]));

/** A bar held up with words on it. */
export type Held = Extract<Shot, { kind: 'under' }>;

/** What Today's picture will be of the first workout in a plan, before there's a Today. */
export function firstShot({ templates, schedule }: Plan): Held {
  const { name, exercises } = templates[schedule[0]?.template ?? 0];
  const work = exercises.flatMap((e) => {
    const muscle = muscles.get(e.name);
    return muscle ? [{ name: e.name, muscle, sets: e.sets }] : [];
  });
  const worked = plannedWork(work);
  return { kind: 'under', view: underOf(worked), glow: workGlow(worked, work), load: 'bare', name };
}

/** The same with nothing trained, for words that aren't a workout's. */
export const plainShot = (name: string): Held => ({ kind: 'under', view: 'front', glow: Array.from({ length: 12 }, () => 0), load: 'bare', name });
