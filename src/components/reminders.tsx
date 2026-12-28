import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { proteinOn } from '@/db/protein';
import { getPlannedNames } from '@/db/schedule';
import { useQuery, useSettings } from '@/db/use-query';
import { getTemplateWork } from '@/db/recommend';
import { lastWaterAt, waterByDay } from '@/db/water';
import { countWorkouts } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { answerProteinQuestion, scheduleProteinQuestion } from '@/lib/protein-question';
import { useNow } from '@/lib/use-now';
import { answerWaterReminders, scheduleWaterReminders } from '@/lib/water-reminders';
import { openReviewReminder, scheduleWorkoutReminders } from '@/lib/workout-reminders';

/** How long after a change they're set again: finishing a workout opens a screen, which goes first. */
const SETTLE = 2000;

/**
 * Keeps this phone's training reminders matching the plan while the app runs: set again whenever the
 * schedule, a time, a template, what's been trained or how it's shown changes, here or on another phone, and when the
 * app comes back, as from allowing notifications in system settings. The question about protein at night and
 * the reminders of water likewise, by their goals and what's been logged, wherever that was. Also opens the
 * Weekly Review from its reminder, logs the glass a water reminder's + Glass asks for, and takes that
 * question's answer.
 */
export function Reminders() {
  const db = useSQLiteContext();
  const today = startOfDay(useNow(true, 60_000));
  const settings = useSettings();
  const times =
    settings &&
    [
      settings.workout_reminder,
      settings.evening_reminder,
      settings.review_reminder,
      settings.unit,
      settings.training_goal,
      settings.accent,
    ].join(' ');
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

  const protein = useQuery((db) => proteinOn(db, today), [today], { tables: ['protein'], keep: true });
  const question = settings && [settings.protein_goal, settings.protein_reminder, settings.accent].join(' ');
  useEffect(() => {
    if (protein !== undefined && question !== undefined) scheduleProteinQuestion(db);
  }, [db, protein, question, today]);

  const water = useQuery(
    async (db) => JSON.stringify([await lastWaterAt(db), ...(await waterByDay(db, today, 1))]),
    [today],
    { tables: ['water'], keep: true },
  );
  const thirst = settings && [settings.water_reminders, settings.water_goal_ml, settings.unit, settings.accent].join(' ');
  useEffect(() => {
    if (water !== undefined && thirst !== undefined) scheduleWaterReminders(db);
  }, [db, water, thirst, today]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      scheduleWorkoutReminders(db);
      scheduleProteinQuestion(db);
      scheduleWaterReminders(db);
    });
    return () => subscription.remove();
  }, [db]);

  useEffect(() => answerWaterReminders(db), [db]);
  useEffect(() => answerProteinQuestion(db), [db]);
  useEffect(() => openReviewReminder(), []);

  return null;
}
