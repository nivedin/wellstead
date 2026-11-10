import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { getPlannedNames } from '@/db/schedule';
import { useQuery, useSettings } from '@/db/use-query';
import { countWorkouts } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { useNow } from '@/lib/use-now';
import { answerWaterReminders } from '@/lib/water-reminders';
import { scheduleWorkoutReminders } from '@/lib/workout-reminders';

/**
 * Keeps this phone's workout reminders matching the plan while the app runs: set again whenever
 * the schedule, the time, a planned template's name or whether today is trained changes, here or
 * on another phone, and when the app comes back, as from allowing notifications in system
 * settings. Also logs the glass a water reminder's + Glass asks for.
 */
export function Reminders() {
  const db = useSQLiteContext();
  const today = startOfDay(useNow(true, 60_000));
  const time = useSettings()?.workout_reminder;
  const planned = useQuery(getPlannedNames, [], { tables: ['schedule', 'template'] });
  const trained = useQuery(async (db) => (await countWorkouts(db, today)).today > 0, [today], {
    tables: ['workout'],
    keep: true,
  });
  const plan = planned && JSON.stringify([...planned]);

  useEffect(() => {
    if (time === undefined || plan === undefined || trained === undefined) return;
    scheduleWorkoutReminders(db);
  }, [db, time, plan, trained, today]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') scheduleWorkoutReminders(db);
    });
    return () => subscription.remove();
  }, [db]);

  useEffect(() => answerWaterReminders(db), [db]);

  return null;
}
