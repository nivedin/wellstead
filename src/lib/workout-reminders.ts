import * as Notifications from 'expo-notifications';

import { getPlannedNames } from '@/db/schedule';
import { getSettings, updateSetting } from '@/db/settings';
import type { Db } from '@/db/types';
import { countWorkouts } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { parseReminderTime, reminderSetting, workoutReminders, type ReminderTime } from '@/lib/reminder-times';
import { askToRemind, remindersAllowed } from '@/lib/water-reminders';

const PREFIX = 'workout-';

// Runs one at a time, so a later change never leaves an earlier one's schedule behind.
let queue = Promise.resolve();

/**
 * Sets the time planned days remind at, asking to show notifications the way Water Reminders does:
 * if that isn't allowed yet, and through system settings once the system won't ask any more.
 */
export async function turnOnWorkoutReminder(db: Db, time: ReminderTime): Promise<void> {
  await updateSetting(db, 'workout_reminder', reminderSetting(time));
  await askToRemind(() => scheduleWorkoutReminders(db, { ask: true }));
}

export async function turnOffWorkoutReminder(db: Db): Promise<void> {
  await updateSetting(db, 'workout_reminder', '');
  await scheduleWorkoutReminders(db);
}

/**
 * Replaces this phone's workout reminders with ones matching the plan, the time, the templates'
 * names and whether today's training is done. Run after anything that changes them. `ask` requests
 * notification permission if needed.
 */
export function scheduleWorkoutReminders(db: Db, { ask = false } = {}): Promise<void> {
  queue = queue.then(() => reschedule(db, ask));
  return queue;
}

async function reschedule(db: Db, ask: boolean): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => n.identifier.startsWith(PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );

    const time = parseReminderTime((await getSettings(db)).workout_reminder);
    const granted = await remindersAllowed({ ask: ask && time !== null });
    if (!time || !granted) return;

    const now = Date.now();
    const trained = (await countWorkouts(db, startOfDay(now))).today > 0;
    const reminders = workoutReminders(await getPlannedNames(db), time, now, trained);
    await Promise.all(
      reminders.map(({ weekday, title, at }) =>
        Notifications.scheduleNotificationAsync({
          identifier: `${PREFIX}${weekday}${at === undefined ? '' : `-${at}`}`,
          content: { title },
          trigger:
            at === undefined
              ? {
                  type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
                  // Sunday is 1 here, and 0 to `Date.getDay`.
                  weekday: weekday + 1,
                  hour: time.hour,
                  minute: time.minute,
                }
              : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
        }),
      ),
    );
  } catch {
    // Notifications are unavailable (for example in Expo Go); the plan still shows in the app.
  }
}
