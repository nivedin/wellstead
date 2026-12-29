import { exerciseNamesByTemplate, listFolders, type TemplateSummary } from '@/db/templates';
import type { TemplateFolder } from '@/db/types';
import { templateTables, useQuery } from '@/db/use-query';
import { lastSecondsByTemplate } from '@/db/workouts';

import { daysAgo } from './days';
import { withoutEquipment } from './labels';
import { nearOf, type Near } from './tabs/near';
import { standOf, type Stand } from './tabs/stand';
import { plannedWork, workoutSize } from './today';
import { upNext } from './up-next';
import { useUpNextInputs } from './use-up-next';

/** A workout to start on Workout: a template, or after them all the one still to be made. */
export type Offer = {
  /** Null for New Template. */
  template: TemplateSummary | null;
  name: string;
  /** How the body stands for it, and the part of it that's near once it's started. */
  stand: Stand;
  near: Near | null;
  /** Its exercises, how much it is, and when it was last done. */
  holds: string[];
  size?: string;
  last?: string;
};

export type Offers = {
  folders: TemplateFolder[];
  offers: Offer[];
  /** The template Today has for today. */
  planned: string | null;
  /** Another day, or a workout finished since, is another occasion to choose one. */
  occasion: string;
};

const blank: Offer = { template: null, name: 'New Template', stand: standOf([]), near: null, holds: [] };

/** Every template there is to start, in the user's own order: undefined until all of it is read. */
export function useOffers(now: number, today: number, paused: boolean): Offers | undefined {
  const inputs = useUpNextInputs(today, paused);
  const folders = useQuery(listFolders, [], { tables: ['template_folder'], paused });
  const names = useQuery(exerciseNamesByTemplate, [], { tables: templateTables, paused });
  const seconds = useQuery(lastSecondsByTemplate, [], { tables: ['workout'], paused });
  if (!inputs || !folders || !names || !seconds) return undefined;

  const { templates, work, lastDone, last } = inputs;
  const offers = templates.map((template): Offer => {
    const holds = names.get(template.id)?.map(withoutEquipment) ?? [];
    const own = work.filter((row) => row.template_id === template.id);
    const done = lastDone.get(template.id);
    return {
      template,
      name: template.name,
      stand: standOf(own),
      near: nearOf(plannedWork(own)),
      holds,
      size: workoutSize(
        holds.length,
        own.reduce((sum, row) => sum + row.sets, 0),
        seconds.get(template.id) ?? null,
      ),
      last: done === undefined ? undefined : daysAgo(done, today),
    };
  });
  return {
    folders,
    offers,
    planned: upNext(inputs, now, today)?.template?.id ?? null,
    occasion: `${today} ${last?.id ?? ''}`,
  };
}

/** What a folder has to start, or all there is; New Template comes last. */
export const offersIn = ({ offers }: Offers, folder: string | null): Offer[] => [
  ...offers.filter(({ template }) => folder === null || template?.folder_id === folder),
  blank,
];
