import { getTemplateWork } from '@/db/recommend';
import { exerciseNamesByTemplate, lastDoneByTemplate, listFolders, listTemplates, type TemplateSummary } from '@/db/templates';
import type { TemplateFolder } from '@/db/types';
import { templateTables, useQuery } from '@/db/use-query';
import { lastSecondsByTemplate } from '@/db/workouts';

import { daysAgo } from './days';
import { withoutEquipment } from './labels';
import { stancesOf, unlit, type Stance } from './tabs/stance';
import { workoutSize } from './today';

/** Someone in the line-up: a template, or at its end the one still to be made. */
export type Person = {
  /** Null for New Template. */
  template: TemplateSummary | null;
  name: string;
  stance: Stance;
  /** Its exercises, how much it is, and when it was last done. */
  holds: string[];
  size?: string;
  last?: string;
};

export type LineUp = { folders: TemplateFolder[]; people: Person[] };

const newcomer: Person = { template: null, name: 'New Template', stance: unlit, holds: [] };

/** Every template as someone in the line-up, in the user's own order: undefined until all of it is read. */
export function useLineUp(today: number, paused: boolean): LineUp | undefined {
  const templates = useQuery(listTemplates, [], { tables: templateTables, paused });
  const folders = useQuery(listFolders, [], { tables: ['template_folder'], paused });
  const names = useQuery(exerciseNamesByTemplate, [], { tables: templateTables, paused });
  const work = useQuery(getTemplateWork, [], { tables: templateTables, paused });
  const lastDone = useQuery(lastDoneByTemplate, [], { tables: ['workout', 'template'], paused });
  const seconds = useQuery(lastSecondsByTemplate, [], { tables: ['workout'], paused });
  if (!templates || !folders || !names || !work || !lastDone || !seconds) return undefined;

  const stances = stancesOf(templates.map((template) => template.id), work);
  const people = templates.map((template): Person => {
    const holds = names.get(template.id)?.map(withoutEquipment) ?? [];
    const sets = work.reduce((sum, row) => sum + (row.template_id === template.id ? row.sets : 0), 0);
    const done = lastDone.get(template.id);
    return {
      template,
      name: template.name,
      stance: stances.get(template.id)!,
      holds,
      size: workoutSize(holds.length, sets, seconds.get(template.id) ?? null),
      last: done === undefined ? undefined : daysAgo(done, today),
    };
  });
  return { folders, people };
}

/** The line-up of one folder, or of them all; it ends with New Template. */
export const lineOf = ({ people }: LineUp, folder: string | null): Person[] => [
  ...people.filter(({ template }) => folder === null || template?.folder_id === folder),
  newcomer,
];
