import { getMuscleLog, getTemplateWork } from '@/db/recommend';
import { getSchedule } from '@/db/schedule';
import { getSettings } from '@/db/settings';
import { lastDoneByTemplate, listTemplates } from '@/db/templates';
import { useQuery } from '@/db/use-query';

import { addDays } from './days';
import { pickUpNext } from './recommend';

/** The workout to do next. Undefined until it's known, null with no templates. */
export function useUpNext(now: number, today: number) {
  const settings = useQuery(getSettings, []);
  const templates = useQuery(listTemplates, []);
  const lastDone = useQuery(lastDoneByTemplate, []);
  const schedule = useQuery(getSchedule, []);
  const log = useQuery((db) => getMuscleLog(db, addDays(today, -28)), [today]);
  const work = useQuery(getTemplateWork, []);

  if (!settings || !templates || !lastDone || !schedule || !log || !work) return undefined;
  return pickUpNext({ templates, schedule, lastDone, log, work, goal: settings.training_goal, now });
}
