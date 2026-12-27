import { facingWorked, type WorkedMuscle } from '../muscle-progress';
import type { Glow } from '../one/scenes';
import type { ExerciseWork, TemplateWork } from '../recommend';
import { plannedWork } from '../today';
import { partOf, workGlow } from './under';

/** How someone stands in a small picture for a workout: hands on their hips or arms down, facing you or away. */
export type Pose = 'hips-front' | 'hips-back' | 'stand-front' | 'stand-back';
/** The box each of those is in, about their middle, in points. */
export const BOX = { width: 250, height: 410 };

/** How someone stands who trains this: turned to what works, with their arms down for the legs. */
export const poseOf = (worked: WorkedMuscle[]): Pose =>
  `${partOf(worked) === 'legs' ? 'stand' : 'hips'}-${facingWorked(worked) > 0 ? 'back' : 'front'}`;

/** The same for a row of them, where no one stands just like the one before. */
export function posesOf(row: WorkedMuscle[][]): Pose[] {
  let before: Pose | null = null;
  return row.map((worked) => {
    let pose = poseOf(worked);
    if (pose === before) pose = (pose.startsWith('hips') ? pose.replace('hips', 'stand') : pose.replace('stand', 'hips')) as Pose;
    before = pose;
    return pose;
  });
}

/** How someone stands who trains something, and how lit each of their muscles is. */
export type Stance = { pose: Pose; glow: Glow };

export function stanceOf(exercises: ExerciseWork[]): Stance {
  const worked = plannedWork(exercises);
  return { pose: poseOf(worked), glow: workGlow(worked, exercises) };
}

/** Someone with nothing to train yet: an empty workout. */
export const unlit: Stance = { pose: 'stand-front', glow: stanceOf([]).glow };

/** Each template's. They go by the templates' own order, so one looks the same wherever it's shown. */
export function stancesOf(ids: string[], work: TemplateWork[]): Map<string, Stance> {
  const own = new Map<string, TemplateWork[]>(ids.map((id) => [id, []]));
  for (const row of work) own.get(row.template_id)?.push(row);
  const poses = posesOf(ids.map((id) => plannedWork(own.get(id)!)));
  return new Map(ids.map((id, i) => [id, { ...stanceOf(own.get(id)!), pose: poses[i] }]));
}
