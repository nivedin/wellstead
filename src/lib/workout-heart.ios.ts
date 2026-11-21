import {
  AuthorizationRequestStatus,
  getRequestStatusForAuthorization,
  isHealthDataAvailable,
  queryQuantitySamples,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';

import type { Db } from '@/db/types';

import { cleanHeart, clipHeart, type HeartSample } from './heart';

const HEART_RATE = 'HKQuantityTypeIdentifierHeartRate';

/** Here heart rate is read from Apple Health, so disconnecting it in Settings stops that too. */
export const fromHealth = true;
const readHeart = { toRead: [HEART_RATE] } as const;

/**
 * A finished workout's heart rate from Apple Health, over its times now: what any app or watch saved
 * there. Nothing of it is kept here. From one source only, the one with the most readings, so two
 * devices never zig-zag into one line. Null without any, and when reading isn't allowed, which
 * HealthKit never tells.
 */
export async function readWorkoutHeart(
  _db: Db,
  workout: { id: string; started_at: number; ended_at: number | null },
): Promise<HeartSample[] | null> {
  const { started_at, ended_at } = workout;
  if (ended_at == null || !isHealthDataAvailable()) return null;
  try {
    const found = await queryQuantitySamples(HEART_RATE, {
      limit: 0,
      ascending: true,
      unit: 'count/min',
      filter: { date: { startDate: new Date(started_at), endDate: new Date(ended_at) } },
    });
    const bySource = new Map<string, [number, number][]>();
    for (const sample of found) {
      const source = sample.sourceRevision?.source.bundleIdentifier ?? '';
      if (!bySource.has(source)) bySource.set(source, []);
      bySource.get(source)!.push([sample.startDate.getTime(), sample.quantity]);
    }
    const most = [...bySource.values()].reduce<[number, number][]>((a, b) => (b.length > a.length ? b : a), []);
    const samples = clipHeart(cleanHeart(most), started_at, ended_at);
    return samples.length > 0 ? samples : null;
  } catch {
    return null;
  }
}

/**
 * Asks once to read heart rate, the first time a finished workout opens: HealthKit keeps whether it
 * asked, so there's nothing to remember here. True when it asked just now.
 */
export async function askHeartAccess(): Promise<boolean> {
  if (!isHealthDataAvailable()) return false;
  try {
    if ((await getRequestStatusForAuthorization(readHeart)) !== AuthorizationRequestStatus.shouldRequest) return false;
    await requestAuthorization(readHeart);
    return true;
  } catch {
    return false;
  }
}
