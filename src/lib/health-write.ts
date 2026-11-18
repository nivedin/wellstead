import type { Db } from '@/db/types';

/**
 * Saving workouts and weight is to Health Connect on Android and Apple Health on iOS, so nothing here. Each turns
 * saving on: true once it's on, false if it stays off, 'denied' where the system won't ask again and it can only
 * be allowed in the Health app (iOS).
 */
export async function turnOnHealthWrite(_db: Db): Promise<boolean | 'denied'> {
  return false;
}

export function writeHealth(_db: Db): Promise<void> {
  return Promise.resolve();
}
