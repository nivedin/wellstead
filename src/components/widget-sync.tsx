import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { accents } from '@/constants/accents';
import { getPlannedNames } from '@/db/schedule';
import { updateSetting } from '@/db/settings';
import { useActiveWorkout, useQuery, useSettings, workoutTables } from '@/db/use-query';
import { getWorkoutDetail, listTrainingLog } from '@/db/workouts';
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
  const settings = useSettings();
  const active = useActiveWorkout();
  // The widget shows the workout in progress, not what's next, until it's finished.
  const next = useUpNext(now, today, !!active);
  // The week's totals can't move during a workout, which would otherwise re-add them at every set.
  const log = useQuery(listTrainingLog, [], { tables: workoutTables, paused: !!active });
  const planned = useQuery(getPlannedNames, [], { tables: ['schedule', 'template'] });
  const id = active?.id;
  const workout = useQuery((db) => (id ? getWorkoutDetail(db, id) : Promise.resolve(null)), [id], {
    tables: workoutTables,
  });
  const steps = useSteps(today);
  const connected = steps.access === 'connected';
  // Off once known to be, and unknown until read.
  const stepsByDay =
    steps.access === undefined || (connected && !steps.days) ? undefined : connected ? steps.days : null;
  // Never over a workout in progress.
  const askForBackground = connected && settings?.background_steps_asked === false && active === null;

  const data =
    next === undefined || !settings || active === undefined || !log || !planned || workout === undefined
      ? null
      : JSON.stringify(
          widgetData({
            next,
            active: active && workout,
            log,
            today,
            unit: settings.unit,
            planned: planned.size,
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
