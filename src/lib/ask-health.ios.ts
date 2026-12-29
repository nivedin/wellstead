import {
  AuthorizationStatus,
  authorizationStatusFor,
  getMostRecentQuantitySample,
  isHealthDataAvailable,
  requestAuthorization,
  WorkoutTypeIdentifier,
} from '@kingstinct/react-native-healthkit';

import { startHealthWrite } from '@/db/health-write';
import { updateSetting } from '@/db/settings';
import type { Db } from '@/db/types';

import { writeHealth } from './health-write';
import type { Body } from './onboarding/facts';

/** An iPad has no Apple Health. */
export const canAskHealth = async (): Promise<boolean> => isHealthDataAvailable();

const WEIGHT = 'HKQuantityTypeIdentifierBodyMass';
const HEIGHT = 'HKQuantityTypeIdentifierHeight';
const toShare = [WorkoutTypeIdentifier, WEIGHT] as const;
const toRead = ['HKQuantityTypeIdentifierStepCount', 'HKQuantityTypeIdentifierHeartRate', WEIGHT, HEIGHT] as const;

/** The last there is of one. Refused, HealthKit says there's none. */
const last = (type: typeof WEIGHT | typeof HEIGHT, unit: 'kg' | 'cm') =>
  getMostRecentQuantitySample(type, unit).then(
    (sample) => sample?.quantity ?? null,
    () => null,
  );

/**
 * Asks Apple Health for all the app uses, in one go: steps, heart rate, weight and height to read, workouts and weight
 * to save. Gives what it has of their body, or null where nothing came of it. HealthKit asks only once, and never says
 * whether reading was refused.
 */
export async function askHealth(db: Db): Promise<Body | null> {
  if (!isHealthDataAvailable()) return null;
  await requestAuthorization({ toShare, toRead });
  await updateSetting(db, 'health_connected', true);
  const saves = toShare.every((type) => authorizationStatusFor(type) === AuthorizationStatus.sharingAuthorized);
  if (saves) {
    await startHealthWrite(db);
    writeHealth(db);
  }
  const [kg, cm] = await Promise.all([last(WEIGHT, 'kg'), last(HEIGHT, 'cm')]);
  return saves || kg !== null || cm !== null ? { kg, cm } : null;
}
