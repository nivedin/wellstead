import { AppState, Linking } from 'react-native';
import {
  deleteRecordsByUuids,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  insertRecords,
  openHealthConnectSettings,
  requestPermission,
  SdkAvailabilityStatus,
  type HealthConnectRecord,
} from 'react-native-health-connect';

import { clearHealthChanges, getHealthChanges, noteHeartAccess, startHealthWrite } from '@/db/health-write';
import { getSettings, updateSetting } from '@/db/settings';
import type { Db } from '@/db/types';

import {
  chunks,
  heartId,
  heartRecord,
  planHealthWrites,
  sessionRecord,
  weightRecord,
  type HealthPlan,
  type HealthWorkout,
} from './health-records';

const writeSessions = { accessType: 'write', recordType: 'ExerciseSession' } as const;
const writeWeight = { accessType: 'write', recordType: 'Weight' } as const;
/** Optional: refused, workouts and weight are still saved, without heart rate. */
const writeHeart = { accessType: 'write', recordType: 'HeartRate' } as const;

type Granted = { accessType: string; recordType: string }[];

const has = (granted: Granted, needed: { recordType: string }) =>
  granted.some((p) => p.accessType === 'write' && p.recordType === needed.recordType);

/** Whether both may be written: one without the other leaves saving off. Heart rate doesn't count. */
const mayWrite = (granted: Granted) => has(granted, writeSessions) && has(granted, writeWeight);

/** A request answered sooner than this was answered by Android, with nothing shown. */
const TOO_QUICK = 600;

/**
 * Turns saving on, asking Health Connect for the write permissions if it hasn't given them all;
 * true once it's on. Heart rate is asked with them, and refusing it alone leaves saving on; given
 * later, in Health Connect's settings, the heart rate that waited is saved then. Refused, it stays
 * off. After two refusals Android stops asking and refuses for itself, so a request refused with no
 * dialog shown opens Health Connect's settings, where they can still be given. With Health Connect
 * missing, it opens its Play Store page.
 */
export async function turnOnHealthWrite(db: Db): Promise<boolean> {
  if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE) {
    await Linking.openURL('market://details?id=com.google.android.apps.healthdata');
    return false;
  }
  await initialize();
  const before = await getGrantedPermissions();
  if (!mayWrite(before) || !has(before, writeHeart)) {
    const asked = Date.now();
    // The dialog is another screen: while it shows, this app isn't the active one.
    let left = false;
    const watching = AppState.addEventListener('change', (state) => {
      if (state !== 'active') left = true;
    });
    const granted = await requestPermission([writeSessions, writeWeight, writeHeart]).finally(() =>
      watching.remove(),
    );
    if (!mayWrite(granted)) {
      if (!left || Date.now() - asked < TOO_QUICK) openHealthConnectSettings();
      return false;
    }
  }
  await startHealthWrite(db);
  writeHealth(db);
  return true;
}

// One save at a time. Asking while one runs runs another straight after, for what changed meanwhile.
let running: Promise<void> | null = null;
let again = false;

/**
 * Saves what's waiting to Health Connect, if saving is on. It never throws: what couldn't be
 * saved goes on waiting, for the next change or the next time the app comes back.
 */
export function writeHealth(db: Db): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await save(db).catch((error) => console.warn('Could not save to Health Connect', error));
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function save(db: Db): Promise<void> {
  if (!(await getSettings(db)).health_write) return;
  if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE) return;
  await initialize();
  const granted = await getGrantedPermissions();
  if (!mayWrite(granted)) {
    // Taken away in Health Connect since: the switch says so, and turning it on asks again.
    await updateSetting(db, 'health_write', false);
    return;
  }
  const heart = has(granted, writeHeart);
  await noteHeartAccess(db, heart);
  for (;;) {
    const changes = await getHealthChanges(db);
    if (!changes) return;
    await put('ExerciseSession', planHealthWrites(changes.workouts, sessionRecord));
    if (heart) await putHeart(changes.workouts);
    await put('Weight', planHealthWrites(changes.weights, weightRecord));
    await clearHealthChanges(db, changes.last);
  }
}

/**
 * Each workout's heart rate, one record per call: a record can hold thousands of readings, too many
 * to send hundreds at once. One whose times no longer hold a reading, or whose workout is deleted,
 * is taken away. Taking away one that was never written can fail, which leaves nothing to undo.
 */
async function putHeart(workouts: HealthWorkout[]) {
  for (const workout of workouts) {
    // A deleted workout's heart rate is gone from here already, so it may have been written.
    if (workout.deleted_at === null && !workout.heart) continue;
    const record = workout.deleted_at === null ? heartRecord(workout) : null;
    if (record) await insertRecords([record]);
    else await deleteRecordsByUuids('HeartRate', [], [heartId(workout.id)]).catch(() => {});
  }
}

/** As many records as go to Health Connect in one call. */
const AT_ONCE = 200;

const clientIds = (records: HealthConnectRecord[]) => records.map((record) => record.metadata!.clientRecordId!);

/**
 * Writes and removes one type of record. A write under an id already there replaces it, as its
 * version is the row's `updated_at`, and one no newer than what's there changes nothing.
 */
async function put(type: 'ExerciseSession' | 'Weight', { write, remove }: HealthPlan<HealthConnectRecord>) {
  for (const records of chunks(write, AT_ONCE)) await insertRecords(records);
  for (const records of chunks(remove, AT_ONCE)) {
    try {
      await deleteRecordsByUuids(type, [], clientIds(records));
    } catch {
      // Health Connect deletes all or none, and none if any isn't there: as one deleted on another
      // phone, which this one never saved. Written first, every one is there to delete.
      await insertRecords(records);
      await deleteRecordsByUuids(type, [], clientIds(records));
    }
  }
}
