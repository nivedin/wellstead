import { getMuscleLog, getTemplateWork } from '@/db/recommend';
import { getSchedule } from '@/db/schedule';
import { lastDoneByTemplate, listTemplates } from '@/db/templates';
import { templateTables, useQuery, useSettings, workoutTables } from '@/db/use-query';

import { addDays } from './days';
import { pickUpNext } from './recommend';

/**
 * The workout to do next. Undefined until it's known, null with no templates. `paused` holds it
 * as it is where it isn't shown, as behind a workout in progress.
 */
export function useUpNext(now: number, today: number, paused = false) {
  const settings = useSettings();
  const templates = useQuery(listTemplates, [], { tables: templateTables, paused });
  const lastDone = useQuery(lastDoneByTemplate, [], { tables: ['workout', 'template'], paused });
  const schedule = useQuery(getSchedule, [], { tables: ['schedule'], paused });
  const log = useQuery((db) => getMuscleLog(db, addDays(today, -28)), [today], { tables: workoutTables, paused });
  const work = useQuery(getTemplateWork, [], { tables: templateTables, paused });

  if (!settings || !templates || !lastDone || !schedule || !log || !work) return undefined;
  return pickUpNext({ templates, schedule, lastDone, log, work, goal: settings.training_goal, now });
}
