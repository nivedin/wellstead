import type { TemplateSummary } from '@/db/templates';
import type { TrainingGoal } from '@/db/types';

import { pickUpNext, templateReason, type LoggedExercise, type TemplateWork, type UpNextPick } from './recommend';
import { todayChoice } from './today';

type Pick = UpNextPick<TemplateSummary>;

/** What Up Next is worked out from. */
export type UpNextInputs = {
  goal: TrainingGoal;
  /** The `today_choice` setting. */
  choice: string;
  templates: TemplateSummary[];
  lastDone: Map<string, number>;
  schedule: Map<number, string>;
  log: LoggedExercise[];
  work: TemplateWork[];
  last: { id: string; name: string; started_at: number } | null;
};

/**
 * The card's own pick, and what Choose Another chose instead for today: a template, null for an
 * empty workout, or undefined without a choice that holds.
 */
export function picks(
  inputs: UpNextInputs,
  now: number,
  today: number,
): { own: Pick | null; chosen: Pick | null | undefined } {
  const { goal, templates, lastDone, schedule, log, work, last } = inputs;
  const own = pickUpNext({ templates, schedule, lastDone, log, work, goal, now });
  const choice = todayChoice(inputs.choice, today, last?.started_at ?? null);
  if (!choice) return { own, chosen: undefined };
  if (choice.template === null) return { own, chosen: null };
  const template = templates.find((t) => t.id === choice.template);
  // Deleted since, or what the card picks anyway, which keeps its own words.
  if (!template || own?.template?.id === template.id) return { own, chosen: undefined };
  return { own, chosen: { template, reason: templateReason(template.id, { log, work, goal, now }) } };
}

/** The workout to do next, or the one chosen for today instead: null for an empty workout, as with no templates. */
export function upNext(inputs: UpNextInputs, now: number, today: number): Pick | null {
  const { own, chosen } = picks(inputs, now, today);
  return chosen === undefined ? own : chosen;
}
