import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';

import type { Db } from '@/db/types';
import { replaceWorkoutExercise, type WorkoutDetail } from '@/db/workouts';

import { pickExercises } from './exercise-pick';
import { ofClient } from './of-client';
import { sheetParams } from './sheet-route';
import { playTick } from './sounds';
import { stopStopwatch } from './stopwatch';

type Entry = WorkoutDetail['exercises'][number];
type Ask = (question: { title: string; action: string }) => Promise<boolean>;

/** A set ticked off: a firm tap and the tick. */
export function ticked() {
  if (process.env.EXPO_OS === 'android') {
    // Android's own confirm tap, made for each phone: an app's vibration is far fainter. Before Android 11 there's none.
    Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm).catch(() =>
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid),
    );
  } else {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid);
  }
  playTick();
}

/** On iOS the workout is a sheet, and a page pushed as a card would open behind it: it comes up as one too. */
export const openHowTo = (db: Db, exerciseId: string) =>
  router.push({ pathname: '/exercise/[id]', params: { id: exerciseId, ...sheetParams, ...ofClient(db) } });

/** Another exercise from the picker takes this one's place. It throws away what's logged, so it asks first when there is any. */
export async function replaceExercise(db: Db, workout: WorkoutDetail, entry: Entry, ask: Ask) {
  const logged = entry.sets.filter((s) => s.completed_at != null).length;
  const title = `Replace and clear ${logged} logged ${logged === 1 ? 'set' : 'sets'}?`;
  if (logged > 0 && !(await ask({ title, action: 'Replace' }))) return;
  const replace = async ([exerciseId]: string[]) => {
    if (!exerciseId) return;
    // Its sets stay, for the new one: a count of one of them was of the old.
    for (const set of entry.sets) stopStopwatch(set.id);
    await replaceWorkoutExercise(db, entry.id, exerciseId);
  };
  pickExercises(db, replace, {
    single: true,
    replacing: entry.exercise_id,
    around: workout.exercises.map((e) => e.exercise_id),
  });
}
