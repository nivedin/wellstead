import * as Notifications from 'expo-notifications';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Linking } from 'react-native';

import { getSettings, updateSetting } from '@/db/settings';
import type { Db } from '@/db/types';
import { lastWaterAt, listWater, logWater } from '@/db/water';
import { addDays, startOfDay } from '@/lib/days';
import { onAnswer } from '@/lib/notification-answers';
import { waterReminderTimes } from '@/lib/reminder-times';
import { glassMl, toDisplayWater, waterUnit } from '@/lib/units';

const PREFIX = 'water-';
/** What gives a reminder its + Glass button. A category's name can't hold ":" or "-". */
const CATEGORY = 'water';
/** What that button sends. */
const GLASS_ACTION = 'glass';

// Runs one at a time, so quick taps never leave a stale schedule behind.
let queue = Promise.resolve();

// Whether the system let notifications show when last checked: undefined until then.
let allowed: boolean | undefined;
const listeners = new Set<() => void>();

function setAllowed(next: boolean) {
  if (next === allowed) return;
  allowed = next;
  listeners.forEach((listener) => listener());
}

/**
 * Whether the system lets reminders show, as last checked; undefined before the first check. It's
 * checked again whenever the app comes back, as from its page in system settings.
 */
export function useRemindersAllowed(db: Db): boolean | undefined {
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') scheduleWaterReminders(db);
    });
    return () => subscription.remove();
  }, [db]);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => allowed,
  );
}

/**
 * Whether notifications may show, asking first with `ask`. What it finds is what
 * `useRemindersAllowed` reports, for every kind of reminder.
 */
export async function remindersAllowed({ ask = false } = {}): Promise<boolean> {
  let { granted } = await Notifications.getPermissionsAsync();
  if (!granted && ask) ({ granted } = await Notifications.requestPermissionsAsync());
  setAllowed(granted);
  return granted;
}

/**
 * For a reminder just turned on: runs `schedule`, which asks to show notifications if that isn't
 * allowed yet. Once the system won't ask any more, it opens the app's page in system settings
 * instead, where they can be allowed.
 */
export async function askToRemind(schedule: () => Promise<void>): Promise<void> {
  const blocked = await Notifications.getPermissionsAsync().then(
    (permission) => !permission.granted && !permission.canAskAgain,
    () => false,
  );
  if (blocked) await Linking.openSettings();
  else await schedule();
}

/** Turns reminders on, asking to show notifications as `askToRemind` does. */
export async function turnOnWaterReminders(db: Db): Promise<void> {
  await updateSetting(db, 'water_reminders', true);
  await askToRemind(() => scheduleWaterReminders(db, { ask: true }));
}

// The system keeps a category once it's set, so once each time the app runs is enough.
let category: Promise<unknown> | undefined;

function setGlassButton(): Promise<unknown> {
  category ??= Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: GLASS_ACTION, buttonTitle: '+ Glass', options: { opensAppToForeground: true } },
  ]).catch(() => {
    // The reminders still show, only with no button.
  });
  return category;
}

/** Logs a glass for each tap on a reminder's + Glass. Returns what stops it. */
export const answerWaterReminders = (db: Db) =>
  onAnswer(({ actionIdentifier }) =>
    actionIdentifier === GLASS_ACTION
      ? () => logGlass(db).catch((error) => console.warn('Could not log a glass from a reminder', error))
      : null,
  );

async function logGlass(db: Db): Promise<void> {
  const { unit } = await getSettings(db);
  await logWater(db, glassMl(unit));
  scheduleWaterReminders(db);
}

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
    const granted = await remindersAllowed({ ask: ask && settings.water_reminders });
    if (!settings.water_reminders || !granted) return;
    await setGlassButton();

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
            categoryIdentifier: CATEGORY,
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
        }),
      ),
    );
  } catch {
    // Notifications are unavailable (for example in Expo Go); logging still works.
  }
}
