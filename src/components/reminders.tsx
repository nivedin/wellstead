import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { getPlannedNames } from '@/db/schedule';
import { useQuery, useSettings } from '@/db/use-query';
import { getTemplateWork } from '@/db/recommend';
import { countWorkouts } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { useNow } from '@/lib/use-now';
import { answerWaterReminders } from '@/lib/water-reminders';
import { openReviewReminder, scheduleWorkoutReminders } from '@/lib/workout-reminders';

/** How long after a change they're set again: finishing a workout opens a screen, which goes first. */
const SETTLE = 2000;

/**
 * Keeps this phone's training reminders matching the plan while the app runs: set again whenever the
 * schedule, a time, a template or what's been trained changes, here or on another phone, and when the
 * app comes back, as from allowing notifications in system settings. Also opens the Weekly Review
 * from its reminder, and logs the glass a water reminder's + Glass asks for.
 */
export function Reminders() {
  const db = useSQLiteContext();
  const today = startOfDay(useNow(true, 60_000));
  const settings = useSettings();
  const times =
    settings && [settings.workout_reminder, settings.evening_reminder, settings.review_reminder].join(' ');
  const plan = useQuery(
    async (db) => JSON.stringify([[...(await getPlannedNames(db))], await getTemplateWork(db)]),
    [],
    { tables: ['schedule', 'template', 'template_exercise', 'template_set'] },
  );
  const trained = useQuery(async (db) => JSON.stringify(await countWorkouts(db, today)), [today], {
    tables: ['workout'],
    keep: true,
  });

  useEffect(() => {
    if (times === undefined || plan === undefined || trained === undefined) return;
    const soon = setTimeout(() => scheduleWorkoutReminders(db), SETTLE);
    return () => clearTimeout(soon);
  }, [db, times, plan, trained, today]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') scheduleWorkoutReminders(db);
    });
    return () => subscription.remove();
  }, [db]);

  useEffect(() => answerWaterReminders(db), [db]);
  useEffect(() => openReviewReminder(), []);

  return null;
}
