import * as Notifications from 'expo-notifications';

import { getSettings } from '@/db/settings';
import type { Db } from '@/db/types';
import { lastWaterAt, listWater } from '@/db/water';
import { addDays, startOfDay } from '@/lib/days';
import { waterReminderTimes } from '@/lib/reminder-times';
import { toDisplayWater, waterUnit } from '@/lib/units';

const PREFIX = 'water-';

// Runs one at a time, so quick taps never leave a stale schedule behind.
let queue = Promise.resolve();

/**
 * Replaces the scheduled water reminders with ones matching the latest drink, the goal and the
 * setting. Run after anything that changes them. `ask` requests notification permission if needed.
 */
export function scheduleWaterReminders(db: Db, { ask = false } = {}): Promise<void> {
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

    const settings = await getSettings(db);
    if (!settings.water_reminders) return;
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted && !(ask && (await Notifications.requestPermissionsAsync()).granted)) return;

    const now = Date.now();
    const today = startOfDay(now);
    const total = (await listWater(db, today)).reduce((sum, d) => sum + d.ml, 0);
    const goal = settings.water_goal_ml;
    const show = (ml: number) => toDisplayWater(ml, settings.unit).toLocaleString();
    const unit = waterUnit(settings.unit);

    const times = waterReminderTimes(await lastWaterAt(db), now, total >= goal);
    await Promise.all(
      times.map((at, i) =>
        Notifications.scheduleNotificationAsync({
          identifier: `${PREFIX}${i}`,
          content: {
            title: 'Water',
            // Tomorrow's reminders start from nothing drunk.
            body: `${show(at < addDays(today, 1) ? total : 0)} / ${show(goal)} ${unit}`,
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
        }),
      ),
    );
  } catch {
    // Notifications are unavailable (for example in Expo Go); logging still works.
  }
}
