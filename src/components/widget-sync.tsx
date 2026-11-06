import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { accents } from '@/constants/accents';
import { getSettings, updateSetting } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { getActiveWorkout, getWorkoutDetail, listTrainingLog } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { isWeekWidgetPlaced, updateHomeWidgets } from '@/lib/home-widgets';
import { askBackgroundSteps } from '@/lib/steps';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';
import { useUpNext } from '@/lib/use-up-next';
import { widgetData } from '@/lib/widget-data';

/** Keeps the home screen widgets up to date while the app runs. */
export function WidgetSync() {
  const db = useSQLiteContext();
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const next = useUpNext(now, today);
  const settings = useQuery(getSettings, []);
  const active = useQuery(getActiveWorkout, []);
  const log = useQuery(listTrainingLog, []);
  const id = active?.id;
  const workout = useQuery((db) => (id ? getWorkoutDetail(db, id) : Promise.resolve(null)), [id]);
  const steps = useSteps(today);
  const connected = steps.access === 'connected';
  // Off once known to be, and unknown until read.
  const stepsByDay = steps.access === undefined || (connected && !steps.days) ? undefined : connected ? steps.days : null;
  // Never over a workout in progress.
  const askForBackground = connected && settings?.background_steps_asked === false && active === null;

  const data =
    next === undefined || !settings || active === undefined || !log || workout === undefined
      ? null
      : JSON.stringify(
          widgetData({
            next,
            active: active && workout,
            log,
            today,
            unit: settings.unit,
            steps: stepsByDay,
            stepGoal: settings.step_goal,
            colors: accents[settings.accent],
          }),
        );

  useEffect(() => {
    if (data) updateHomeWidgets(JSON.parse(data));
  }, [data]);

  // Someone who connected before this widget existed hasn't been asked. `now` rechecks for one just placed.
  useEffect(() => {
    if (!askForBackground || !isWeekWidgetPlaced()) return;
    updateSetting(db, 'background_steps_asked', true);
    askBackgroundSteps();
  }, [db, askForBackground, now]);

  return null;
}
