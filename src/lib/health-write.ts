import type { Db } from '@/db/types';

/** Saving workouts and weight is to Health Connect, so Android only. */
export async function turnOnHealthWrite(_db: Db): Promise<boolean> {
  return false;
}

export function writeHealth(_db: Db): Promise<void> {
  return Promise.resolve();
}
