import {
  getSdkStatus,
  initialize,
  requestPermission,
  SdkAvailabilityStatus,
} from 'react-native-health-connect';

import { startHealthWrite } from '@/db/health-write';
import { updateSetting } from '@/db/settings';
import type { Db } from '@/db/types';

import { writeHealth } from './health-write';
import type { Body } from './onboarding/facts';

/** Not where Health Connect would have to be installed first. */
export const canAskHealth = async (): Promise<boolean> => (await getSdkStatus()) === SdkAvailabilityStatus.SDK_AVAILABLE;

const reads = [
  { accessType: 'read', recordType: 'Steps' },
  // Lets the home screen widget keep counting while the app is closed.
  { accessType: 'read', recordType: 'BackgroundAccessPermission' },
] as const;
const saves = [
  { accessType: 'write', recordType: 'ExerciseSession' },
  { accessType: 'write', recordType: 'Weight' },
  // Optional: refused, workouts and weight are still saved, without heart rate.
  { accessType: 'write', recordType: 'HeartRate' },
] as const;

/**
 * Asks Health Connect for all the app uses, in one go: steps to read, workouts, weight and heart rate to save. Null where
 * nothing was allowed. A weight or a height isn't read here: Google allows that app by app, and hasn't been asked.
 */
export async function askHealth(db: Db): Promise<Body | null> {
  await initialize();
  const granted = await requestPermission([...reads, ...saves]);
  const has = ({ accessType, recordType }: (typeof reads | typeof saves)[number]) =>
    granted.some((given) => given.accessType === accessType && given.recordType === recordType);
  if (has(reads[0])) await updateSetting(db, 'health_connected', true);
  if (has(saves[0]) && has(saves[1])) {
    await startHealthWrite(db);
    writeHealth(db);
  }
  return granted.length > 0 ? { kg: null, cm: null } : null;
}
