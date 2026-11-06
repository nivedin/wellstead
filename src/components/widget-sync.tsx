import { useEffect } from 'react';

import { accents } from '@/constants/accents';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { getActiveWorkout, listTrainingLog } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { updateHomeWidgets } from '@/lib/home-widgets';
import { useNow } from '@/lib/use-now';
import { useUpNext } from '@/lib/use-up-next';
import { widgetData } from '@/lib/widget-data';

/** Keeps the home screen widgets up to date while the app runs. */
export function WidgetSync() {
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const next = useUpNext(now, today);
  const settings = useQuery(getSettings, []);
  const active = useQuery(getActiveWorkout, []);
  const log = useQuery(listTrainingLog, []);

  const data =
    next === undefined || !settings || active === undefined || !log
      ? null
      : JSON.stringify(widgetData({ next, active, log, today, colors: accents[settings.accent] }));

  useEffect(() => {
    if (data) updateHomeWidgets(JSON.parse(data));
  }, [data]);

  return null;
}
