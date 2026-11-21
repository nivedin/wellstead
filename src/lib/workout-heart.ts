import { getWorkoutHeart } from '@/db/heart';
import type { Db } from '@/db/types';

import type { HeartSample } from './heart';

/** Here heart rate is the app's own, kept from the watch: disconnecting a health app leaves it. */
export const fromHealth = false;

/** A finished workout's heart rate within its times, or null: here, what a watch measured and handed over. */
export function readWorkoutHeart(
  db: Db,
  workout: { id: string; started_at: number; ended_at: number | null },
): Promise<HeartSample[] | null> {
  return getWorkoutHeart(db, workout);
}

/** Only Apple Health asks to be read; here the heart rate is the app's own. */
export async function askHeartAccess(): Promise<boolean> {
  return false;
}
