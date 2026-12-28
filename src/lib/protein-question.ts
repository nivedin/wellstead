import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

import { proteinOn, reachProtein } from '@/db/protein';
import { getSettings, updateSetting } from '@/db/settings';
import type { Db } from '@/db/types';
import { startOfDay } from '@/lib/days';
import { onAnswer } from '@/lib/notification-answers';
import { parseReminderTime, proteinQuestions, reminderSetting, type ReminderTime } from '@/lib/reminder-times';
import { replaceReminders, type Reminder } from '@/lib/replace-reminders';
import { askToRemind, remindersAllowed } from '@/lib/water-reminders';

const PREFIX = 'protein-';
/** What gives the question its two answers. A category's name can't hold ":" or "-". */
const CATEGORY = 'protein';
const YES = 'yes';
const NO = 'no';

// Runs one at a time, so a later change never leaves an earlier one's schedule behind.
let queue = Promise.resolve();

/** Sets the time the question comes at, asking to show notifications as `askToRemind` does. */
export async function turnOnProteinQuestion(db: Db, time: ReminderTime): Promise<void> {
  await updateSetting(db, 'protein_reminder', reminderSetting(time));
  await askToRemind(() => scheduleProteinQuestion(db, { ask: true }));
}

/**
 * Replaces the nights' questions with ones matching the goal, the time and what's been logged today: none tonight
 * once the goal is reached. Run after anything that changes them. `ask` requests notification permission if needed.
 */
export function scheduleProteinQuestion(db: Db, { ask = false } = {}): Promise<void> {
  queue = queue.then(() => reschedule(db, ask));
  return queue;
}

// The system keeps a category once it's set, so once each time the app runs is enough.
let category: Promise<unknown> | undefined;

function setAnswers(): Promise<unknown> {
  // Yes opens the app, to be seen reaching the goal, and as nothing runs in an app that's closed. No needs nothing.
  category ??= Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: YES, buttonTitle: 'Yes', options: { opensAppToForeground: true } },
    { identifier: NO, buttonTitle: 'No', options: { opensAppToForeground: false } },
  ]).catch(() => {
    // It still asks, and is answered on its page.
  });
  return category;
}

async function reschedule(db: Db, ask: boolean): Promise<void> {
  try {
    const { protein_goal: goal, protein_reminder, accent } = await getSettings(db);
    const time = goal > 0 ? parseReminderTime(protein_reminder) : null;
    const granted = await remindersAllowed({ ask: ask && time !== null });
    if (!time || !granted) return await replaceReminders(PREFIX, [], accent);
    await setAnswers();

    const now = Date.now();
    const today = startOfDay(now);
    const logged = await proteinOn(db, today);
    const questions = proteinQuestions(time, now, logged < goal).map(({ day, at }): Reminder => {
      // The days to come start from nothing.
      const grams = day === today ? logged : 0;
      return {
        identifier: `${PREFIX}${day}`,
        content: {
          title: 'Protein',
          body: `Did you reach ${goal} g today?`,
          categoryIdentifier: CATEGORY,
          data: { day, at },
        },
        note: {
          of: 'number',
          number: grams.toLocaleString(),
          under: `of ${goal.toLocaleString()} g`,
          beside: { of: 'figure', share: Math.min(1, grams / goal) },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
      };
    });
    await replaceReminders(PREFIX, questions, accent);
  } catch {
    // Notifications are unavailable (for example in Expo Go); logging still works.
  }
}

/**
 * Answers the question: Yes logs what was left and shows the goal reached, No changes nothing, and a tap on the
 * question itself asks it on the page. Returns what stops it.
 */
export const answerProteinQuestion = (db: Db) =>
  onAnswer(({ actionIdentifier, notification: { request } }) => {
    if (!request.identifier.startsWith(PREFIX)) return null;
    return async () => {
      if (actionIdentifier === NO) return;
      const day = Number(request.content.data?.day);
      if (actionIdentifier !== YES) return router.navigate({ pathname: '/protein', params: { day, mode: 'ask' } });
      const logged = await reachProtein(db, day);
      router.navigate({ pathname: '/protein', params: { day, ...(logged && { logged }) } });
    };
  });
