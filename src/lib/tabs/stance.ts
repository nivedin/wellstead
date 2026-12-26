import type { Glow } from '../one/scenes';
import type { ExerciseWork, TemplateWork } from '../recommend';
import { plannedWork } from '../today';
import { posesOf, poseOf, type Pose } from './line';
import { workGlow } from './under';

/** How someone stands who trains something, and how lit each of their muscles is. */
export type Stance = { pose: Pose; glow: Glow };

export function stanceOf(exercises: ExerciseWork[]): Stance {
  const worked = plannedWork(exercises);
  return { pose: poseOf(worked), glow: workGlow(worked, exercises) };
}

/** Someone with nothing to train yet: a new template, an empty workout. */
export const unlit: Stance = { pose: 'stand-front', glow: stanceOf([]).glow };

/** Each template's. They go by the templates' own order, so one looks the same wherever it's shown. */
export function stancesOf(ids: string[], work: TemplateWork[]): Map<string, Stance> {
  const own = new Map<string, TemplateWork[]>(ids.map((id) => [id, []]));
  for (const row of work) own.get(row.template_id)?.push(row);
  const poses = posesOf(ids.map((id) => plannedWork(own.get(id)!)));
  return new Map(ids.map((id, i) => [id, { ...stanceOf(own.get(id)!), pose: poses[i] }]));
}
