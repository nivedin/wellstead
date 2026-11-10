import { AppState, Linking, Platform } from 'react-native';
import {
  aggregateGroupByPeriod,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  requestPermission,
  SdkAvailabilityStatus,
} from 'react-native-health-connect';

import { addDays } from './days';
import { stepsByDay } from './steps-days';

/** Where steps stand: readable, waiting for permission, or Health Connect missing. */
export type StepsAccess = 'connected' | 'disconnected' | 'install';

// Samsung phones read Samsung Health through Health Connect, and Samsung Health is the name people know.
export const stepsSource =
  (Platform.constants as { Brand?: string }).Brand?.toLowerCase() === 'samsung' ? 'Samsung Health' : 'Health Connect';

/** Health Connect comes with Android, or installs from the Play Store. */
export const hasStepsSource = () => true;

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

/** A request answered sooner than this was answered by Android, with nothing shown. */
const TOO_QUICK = 600;

/**
 * Asks for steps; true once granted. After two refusals Android stops asking and refuses for
 * itself, so a request refused with no dialog shown opens Health Connect's settings, where access
 * can still be granted.
 */
export async function connectSteps(access: StepsAccess): Promise<boolean> {
  if (access === 'install') {
    await Linking.openURL('market://details?id=com.google.android.apps.healthdata');
    return false;
  }
  await initialize();
  const asked = Date.now();
  // The dialog is another screen: while it shows, this app isn't the active one.
  let left = false;
  const watching = AppState.addEventListener('change', (state) => {
    if (state !== 'active') left = true;
  });
  const granted = await requestPermission([readSteps, readInBackground]).finally(() => watching.remove());
  if (granted.some((p) => p.accessType === 'read' && p.recordType === 'Steps')) return true;
  if (!left || Date.now() - asked < TOO_QUICK) openHealthConnectSettings();
  return false;
}

/** For someone who connected steps before the widget needed this. */
export async function askBackgroundSteps(): Promise<void> {
  await initialize();
  const granted = await getGrantedPermissions();
  if (!granted.some((p) => p.recordType === readInBackground.recordType)) await requestPermission([readInBackground]);
}

/** Steps on each of the `days` days ending with `lastDay`, oldest first. */
export async function readStepsByDay(lastDay: number, days = 7): Promise<{ day: number; value: number }[]> {
  const firstDay = addDays(lastDay, -(days - 1));
  // One read for all of them, cut at each local midnight. Health Connect merges overlapping counts,
  // such as a phone's and a watch's.
  const buckets = await aggregateGroupByPeriod({
    recordType: 'Steps',
    timeRangeFilter: {
      operator: 'between',
      startTime: new Date(firstDay).toISOString(),
      endTime: new Date(addDays(lastDay, 1)).toISOString(),
    },
    timeRangeSlicer: { period: 'DAYS', length: 1 },
  });
  return stepsByDay(
    buckets.map((bucket) => ({ startTime: bucket.startTime, total: bucket.result.COUNT_TOTAL })),
    firstDay,
    days,
  );
}
