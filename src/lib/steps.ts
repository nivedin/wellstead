import { Linking, Platform } from 'react-native';
import {
  aggregateRecord,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  requestPermission,
  SdkAvailabilityStatus,
} from 'react-native-health-connect';

import { addDays } from './days';

/** Where steps stand: readable, waiting for permission, or Health Connect missing. */
export type StepsAccess = 'connected' | 'disconnected' | 'install';

// Samsung phones read Samsung Health through Health Connect, and Samsung Health is the name people know.
export const stepsSource =
  (Platform.constants as { Brand?: string }).Brand?.toLowerCase() === 'samsung' ? 'Samsung Health' : 'Health Connect';

const readSteps = { accessType: 'read', recordType: 'Steps' } as const;
// Lets the home screen widget keep counting while the app is closed.
const readInBackground = { accessType: 'read', recordType: 'BackgroundAccessPermission' } as const;

/** Null where this platform has no steps source. */
export async function getStepsAccess(): Promise<StepsAccess | null> {
  if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE) return 'install';
  await initialize();
  const granted = await getGrantedPermissions();
  return granted.some((p) => p.accessType === 'read' && p.recordType === 'Steps') ? 'connected' : 'disconnected';
}

/**
 * Asks for steps; true once granted. After two refusals Android stops asking, so a refused
 * request opens Health Connect's settings next time, where access can still be granted.
 */
export async function connectSteps(access: StepsAccess, refusedBefore: boolean): Promise<boolean> {
  if (access === 'install') {
    await Linking.openURL('market://details?id=com.google.android.apps.healthdata');
    return false;
  }
  if (refusedBefore) {
    openHealthConnectSettings();
    return false;
  }
  await initialize();
  const granted = await requestPermission([readSteps, readInBackground]);
  return granted.some((p) => p.accessType === 'read' && p.recordType === 'Steps');
}

/** For someone who connected steps before the widget needed this. */
export async function askBackgroundSteps(): Promise<void> {
  await initialize();
  const granted = await getGrantedPermissions();
  if (!granted.some((p) => p.recordType === readInBackground.recordType)) await requestPermission([readInBackground]);
}

/** Steps on each of the `days` days ending with `lastDay`, oldest first. */
export async function readStepsByDay(lastDay: number, days = 7): Promise<{ day: number; value: number }[]> {
  return Promise.all(
    Array.from({ length: days }, async (_, i) => {
      const day = addDays(lastDay, i - (days - 1));
      // Health Connect merges overlapping counts, such as a phone's and a watch's.
      const result = await aggregateRecord({
        recordType: 'Steps',
        timeRangeFilter: {
          operator: 'between',
          startTime: new Date(day).toISOString(),
          endTime: new Date(addDays(day, 1)).toISOString(),
        },
      });
      return { day, value: result.COUNT_TOTAL };
    }),
  );
}
