import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

import { getPlannedNames, getSchedule } from '@/db/schedule';
import { getSettings, updateSetting } from '@/db/settings';
import { getStreak } from '@/db/streak';
import type { Db } from '@/db/types';
import { getTemplateAhead } from '@/db/widget-days';
import { countWorkouts } from '@/db/workouts';
import { addDays, startOfDay } from '@/lib/days';
import { onAnswer } from '@/lib/notification-answers';
import {
  nightReminders,
  parseReminderTime,
  reminderSetting,
  workoutReminders,
  type ReminderTime,
  type ToldWorkout,
} from '@/lib/reminder-times';
import { replaceReminders, type Reminder } from '@/lib/replace-reminders';
import { barLoad } from '@/lib/streak';
import { firstNames } from '@/lib/today';
import { askToRemind, remindersAllowed } from '@/lib/water-reminders';

const { WEEKLY, DATE } = Notifications.SchedulableTriggerInputTypes;
const PREFIX = 'workout-';
const NIGHT_PREFIX = 'night-';
/** The one that opens the Weekly Review. */
const REVIEW = `${NIGHT_PREFIX}review`;

export type TrainingReminder = 'evening_reminder' | 'workout_reminder' | 'review_reminder';

// Runs one at a time, so a later change never leaves an earlier one's schedule behind.
let queue = Promise.resolve();

/**
 * Sets the time a reminder comes at, asking to show notifications the way Water Reminders does:
 * if that isn't allowed yet, and through system settings once the system won't ask any more.
 */
export async function turnOnReminder(db: Db, reminder: TrainingReminder, time: ReminderTime): Promise<void> {
  await updateSetting(db, reminder, reminderSetting(time));
  await askToRemind(() => scheduleWorkoutReminders(db, { ask: true }));
}

export async function turnOffReminder(db: Db, reminder: TrainingReminder): Promise<void> {
  await updateSetting(db, reminder, '');
  await scheduleWorkoutReminders(db);
}

/**
 * Replaces this phone's training reminders with ones matching the plan, the times, the templates and
 * what's been trained. Run after anything that changes them. `ask` requests notification permission
 * if needed.
 */
export function scheduleWorkoutReminders(db: Db, { ask = false } = {}): Promise<void> {
  queue = queue.then(() => reschedule(db, ask));
  return queue;
}

/** Each planned weekday's workout as it's to be done the next time that day comes. */
async function plannedWorkouts(db: Db, today: number) {
  const schedule = await getSchedule(db);
  const planned = new Map<number, ToldWorkout>();
  for (const [weekday, name] of await getPlannedNames(db)) {
    const template = schedule.get(weekday);
    if (!template) continue;
    const next = addDays(today, (weekday - new Date(today).getDay() + 7) % 7);
    const { took, lifts, body } = await getTemplateAhead(db, template, next);
    const line = [firstNames(lifts.map((lift) => lift.name), 2, 34), took].filter(Boolean).join(' · ');
    planned.set(weekday, { name, line, note: lifts.length > 0 ? { of: 'lifts', lifts, body } : undefined });
  }
  return planned;
}

const weekly = (weekday: number, { hour, minute }: ReminderTime): Notifications.WeeklyTriggerInput => ({
  type: WEEKLY,
  // Sunday is 1 here, and 0 to `Date.getDay`.
  weekday: weekday + 1,
  hour,
  minute,
});

async function reschedule(db: Db, ask: boolean): Promise<void> {
  try {
    const settings = await getSettings(db);
    const day = parseReminderTime(settings.workout_reminder);
    const evening = parseReminderTime(settings.evening_reminder);
    const review = parseReminderTime(settings.review_reminder);
    const wanted = day !== null || evening !== null || review !== null;
    const granted = await remindersAllowed({ ask: ask && wanted });
    const days: Reminder[] = [];
    const nights: Reminder[] = [];

    if (wanted && granted) {
      const now = Date.now();
      const today = startOfDay(now);
      const planned = await plannedWorkouts(db, today);
      const trained = await countWorkouts(db, today);

      if (day) {
        const names = new Map([...planned].map(([weekday, { name }]) => [weekday, name]));
        for (const { weekday, title, at } of workoutReminders(names, day, now, trained.today > 0)) {
          const { line, note } = planned.get(weekday)!;
          days.push({
            identifier: `${PREFIX}${weekday}${at === undefined ? '' : `-${at}`}`,
            content: { title, body: line },
            note,
            trigger: at === undefined ? weekly(weekday, day) : { type: DATE, date: at },
          });
        }
      }

      const { week: workouts } = trained;
      const under = workouts === 1 ? 'workout' : 'workouts';
      const bar = { of: 'bar', load: barLoad(await getStreak(db, now)) } as const;
      const week = { workouts, note: { of: 'number', number: String(workouts), under, beside: bar } as const };
      for (const { id, title, body, note, weekday, at } of nightReminders({ planned, evening, review, now, week })) {
        nights.push({
          identifier: `${NIGHT_PREFIX}${id}`,
          content: { title, body },
          note,
          trigger: at === undefined ? weekly(weekday!, evening!) : { type: DATE, date: at },
        });
      }
    }
    await replaceReminders(PREFIX, days, settings.accent);
    await replaceReminders(NIGHT_PREFIX, nights, settings.accent);
  } catch {
    // Notifications are unavailable (for example in Expo Go); the plan still shows in the app.
  }
}

/** Opens the Weekly Review when its reminder is tapped, also as what opened the app. Returns what stops it. */
export const openReviewReminder = () =>
  onAnswer(({ notification }) => (notification.request.identifier === REVIEW ? () => router.navigate('/review') : null));
