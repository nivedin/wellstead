import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

import { getTemplateExercises } from '@/db/recommend';
import { getPlannedNames, getSchedule } from '@/db/schedule';
import { getSettings, updateSetting } from '@/db/settings';
import type { Db } from '@/db/types';
import { countWorkouts, getLastTemplateSeconds, getTrainingDays } from '@/db/workouts';
import { startOfDay, startOfWeek } from '@/lib/days';
import {
  nightReminders,
  parseReminderTime,
  reminderSetting,
  workoutReminders,
  type ReminderTime,
} from '@/lib/reminder-times';
import { workoutSize } from '@/lib/today';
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

/** Each planned weekday's workout, with its size: "5 exercises · 55min". */
async function plannedWorkouts(db: Db) {
  const schedule = await getSchedule(db);
  const planned = new Map<number, { name: string; size?: string }>();
  for (const [weekday, name] of await getPlannedNames(db)) {
    const template = schedule.get(weekday);
    if (!template) continue;
    const exercises = await getTemplateExercises(db, template);
    const sets = exercises.reduce((sum, e) => sum + e.sets, 0);
    planned.set(weekday, { name, size: workoutSize(exercises.length, sets, await getLastTemplateSeconds(db, template)) });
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
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => n.identifier.startsWith(PREFIX) || n.identifier.startsWith(NIGHT_PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );

    const settings = await getSettings(db);
    const day = parseReminderTime(settings.workout_reminder);
    const evening = parseReminderTime(settings.evening_reminder);
    const review = parseReminderTime(settings.review_reminder);
    const wanted = day !== null || evening !== null || review !== null;
    const granted = await remindersAllowed({ ask: ask && wanted });
    if (!wanted || !granted) return;

    const now = Date.now();
    const today = startOfDay(now);
    const planned = await plannedWorkouts(db);
    const requests: Notifications.NotificationRequestInput[] = [];

    if (day) {
      const trained = (await countWorkouts(db, today)).today > 0;
      const names = new Map([...planned].map(([weekday, { name }]) => [weekday, name]));
      for (const { weekday, title, at } of workoutReminders(names, day, now, trained)) {
        requests.push({
          identifier: `${PREFIX}${weekday}${at === undefined ? '' : `-${at}`}`,
          content: { title },
          trigger: at === undefined ? weekly(weekday, day) : { type: DATE, date: at },
        });
      }
    }

    const trainedThisWeek = (await getTrainingDays(db, startOfWeek(today))).length > 0;
    for (const { id, title, body, weekday, at } of nightReminders({ planned, evening, review, now, trainedThisWeek })) {
      requests.push({
        identifier: `${NIGHT_PREFIX}${id}`,
        content: { title, body },
        trigger: at === undefined ? weekly(weekday!, evening!) : { type: DATE, date: at },
      });
    }
    await Promise.all(requests.map((request) => Notifications.scheduleNotificationAsync(request)));
  } catch {
    // Notifications are unavailable (for example in Expo Go); the plan still shows in the app.
  }
}

/** Opens the Weekly Review when its reminder is tapped, also as what opened the app. Returns what stops it. */
export function openReviewReminder(): () => void {
  const open = (response: Notifications.NotificationResponse | null) => {
    if (response?.notification.request.identifier !== REVIEW) return;
    try {
      // It can arrive twice: as it happens, and as what last opened the app.
      Notifications.clearLastNotificationResponse();
    } catch {
      // It can't be cleared here.
    }
    router.navigate('/review');
  };
  try {
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    try {
      open(Notifications.getLastNotificationResponse());
    } catch {
      // Only taps from here on, then.
    }
    return () => subscription.remove();
  } catch {
    // Notifications are unavailable (for example in Expo Go).
    return () => {};
  }
}
