import { getExercisesInOrder, getMuscleLog, getTemplateWork } from '@/db/recommend';
import { getSchedule } from '@/db/schedule';
import { lastDoneByTemplate, listTemplates, type TemplateSummary } from '@/db/templates';
import { templateTables, useQuery, useSettings, workoutTables } from '@/db/use-query';
import { getLastWorkout, lastSecondsByTemplate } from '@/db/workouts';

import { addDays } from './days';
import { pickUpNext, rankTemplates, templateReason, type UpNextPick } from './recommend';
import { stanceOf, stancesOf, unlit, type Stance } from './tabs/stance';
import { todayChoice } from './today';
import { formatHoursMinutes } from './units';

type Pick = UpNextPick<TemplateSummary>;

/** What Up Next is worked out from: undefined until all of it is read. */
export function useUpNextInputs(today: number, paused: boolean) {
  const settings = useSettings();
  const templates = useQuery(listTemplates, [], { tables: templateTables, paused });
  const lastDone = useQuery(lastDoneByTemplate, [], { tables: ['workout', 'template'], paused });
  const schedule = useQuery(getSchedule, [], { tables: ['schedule'], paused });
  const log = useQuery((db) => getMuscleLog(db, addDays(today, -28)), [today], { tables: workoutTables, paused });
  const work = useQuery(getTemplateWork, [], { tables: templateTables, paused });
  const last = useQuery(getLastWorkout, [], { tables: ['workout'], paused });

  if (!settings || !templates || !lastDone || !schedule || !log || !work || last === undefined) return undefined;
  return { goal: settings.training_goal, choice: settings.today_choice, templates, lastDone, schedule, log, work, last };
}

export type UpNextInputs = NonNullable<ReturnType<typeof useUpNextInputs>>;

/**
 * The card's own pick, and what Choose Another chose instead for today: a template, null for an
 * empty workout, or undefined without a choice that holds.
 */
function picks(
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

/**
 * `upNext`, undefined until it's known. `paused` holds it as it is where it isn't shown, as behind a
 * workout in progress.
 */
export function useUpNext(now: number, today: number, paused = false) {
  const inputs = useUpNextInputs(today, paused);
  return inputs && upNext(inputs, now, today);
}

/** A workout Choose Another offers. Choosing it stores `choice`: undefined goes back to the card's own pick. */
export type ChoiceRow = {
  key: string;
  name: string;
  detail?: string;
  /** The figure that stands for it. */
  stance: Stance;
  selected: boolean;
  choice: string | null | undefined;
};

const line = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ') || undefined;
const exercises = (count: number) => (count > 0 ? `${count} ${count === 1 ? 'exercise' : 'exercises'}` : undefined);

/**
 * What Choose Another offers today: the card's own pick, then every other template, best first, each
 * with what the card would say of it and how long it took last time; and an empty workout.
 */
export function useChoices(now: number, today: number): { workouts: ChoiceRow[]; empty: ChoiceRow } | undefined {
  const inputs = useUpNextInputs(today, false);
  const seconds = useQuery(lastSecondsByTemplate, [], { tables: ['workout'] });
  const found = inputs && picks(inputs, now, today);
  const planIds = found?.own?.plan?.exercise_ids ?? [];
  const planned = useQuery((db) => getExercisesInOrder(db, planIds), [planIds], { tables: ['exercise'] });
  if (!inputs || !found || !seconds || !planned) return undefined;

  const { goal, templates, lastDone, log, work } = inputs;
  const { own, chosen } = found;
  const stances = stancesOf(templates.map((template) => template.id), work);
  const current = chosen === undefined ? own : chosen;
  const size = (id: string) => {
    const took = seconds.get(id);
    return took ? formatHoursMinutes(took) : exercises(work.filter((row) => row.template_id === id).length);
  };

  const ranked = rankTemplates({ templates, lastDone, log, work, goal, now });
  const ownTemplate = own?.template;
  const workouts: ChoiceRow[] = [
    ...(own?.plan
      ? [
          {
            key: 'plan',
            name: own.plan.name,
            detail: line(own.reason, exercises(own.plan.exercise_ids.length)),
            stance: stanceOf(planned),
            selected: chosen === undefined,
            choice: undefined,
          },
        ]
      : []),
    ...(ownTemplate ? [ownTemplate, ...ranked.filter((t) => t.id !== ownTemplate.id)] : ranked).map((template) => {
      const mine = template.id === ownTemplate?.id;
      return {
        key: template.id,
        name: template.name,
        detail: line(mine ? own?.reason : templateReason(template.id, { log, work, goal, now }), size(template.id)),
        stance: stances.get(template.id)!,
        selected: current?.template?.id === template.id,
        choice: mine ? undefined : template.id,
      };
    }),
  ];
  return {
    workouts,
    empty: {
      key: 'empty',
      name: 'Empty Workout',
      stance: unlit,
      selected: current === null,
      choice: own === null ? undefined : null,
    },
  };
}
