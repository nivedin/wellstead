import { router } from 'expo-router';

import { glide, type Carry, type Look } from '@/components/glide/glide';
import { getWorkoutRecap, type WorkoutRecap } from '@/db/recap';
import { getWorkoutWork } from '@/db/recommend';
import { getPlannedNames } from '@/db/schedule';
import { getSettings, type Settings } from '@/db/settings';
import { finishedWeek, getStreakAfter, getWeekDays, type DayWorkout } from '@/db/streak';
import type { Db } from '@/db/types';
import { getFinishSummary, type FinishSummary } from '@/db/workouts';

import { startOfDay, startOfWeek } from './days';
import { ofClient } from './of-client';
import type { ExerciseWork } from './recommend';
import type { Streak } from './streak';

export type FinishPage = {
  summary: FinishSummary;
  recap: WorkoutRecap;
  work: ExerciseWork[];
  streak: Streak;
  /** The day it was begun, and that week's days. */
  day: number;
  days: { workouts: (DayWorkout | null)[]; planned: Set<number> };
  /** It finished its week, which has the next screen. */
  week: boolean;
};

export async function getFinishPage(db: Db, id: string): Promise<FinishPage | null> {
  const summary = await getFinishSummary(db, id);
  if (!summary) return null;
  const now = Date.now();
  const day = startOfDay(summary.started_at);
  return {
    summary,
    recap: await getWorkoutRecap(db, id),
    work: await getWorkoutWork(db, id),
    streak: await getStreakAfter(db, id, now),
    day,
    days: {
      workouts: await getWeekDays(db, startOfWeek(day)),
      planned: new Set((await getPlannedNames(db)).keys()),
    },
    week: await finishedWeek(db, id, now),
  };
}

const DONE: Look = { of: 'button', props: { kind: 'done', title: 'Done', onPress: () => {} } };

let read: { id: string; page: FinishPage | null; settings: Settings } | undefined;

/**
 * Opens a finished workout's page over the workout's, which leaves with it: iOS closes a replaced sheet
 * before it opens the next, and Today would show between. Read first, so the page opens full, not blank. What it's
 * `carry`ing goes on to it, and so does the main button.
 */
export async function openFinishPage(db: Db, id: string, carry: Carry) {
  try {
    read = { id, page: await getFinishPage(db, id), settings: await getSettings(db) };
  } catch (error) {
    // The page reads it again.
    console.error(error);
  }
  glide({
    from: 'workout',
    carry: { ...carry, go: { look: DONE } },
    change: () => router.push({ pathname: '/workout-finish', params: { id, ...ofClient(db) } }),
  });
}

/** What was read before the page opened, to show until its own queries answer. */
export const readFinishPage = (id: string) => (read?.id === id ? read : undefined);
