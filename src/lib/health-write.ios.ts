import {
  AuthorizationStatus,
  authorizationStatusFor,
  deleteObjects,
  isHealthDataAvailable,
  requestAuthorization,
  saveQuantitySample,
  saveWorkoutSample,
  WorkoutActivityType,
  WorkoutTypeIdentifier,
} from '@kingstinct/react-native-healthkit';

import { clearHealthChanges, getHealthChanges, startHealthWrite } from '@/db/health-write';
import { getSettings, updateSetting } from '@/db/settings';
import type { Db } from '@/db/types';

import { planHealthWrites, type HealthPlan } from './health-records';
import { weightSample, workoutSample, type WeightSample, type WorkoutSample } from './health-write-samples';

const BODY_MASS = 'HKQuantityTypeIdentifierBodyMass';
const toShare = [WorkoutTypeIdentifier, BODY_MASS] as const;

/** Where writing each stands. Unlike reading, HealthKit says whether writing was refused. */
const writeStatus = () => toShare.map((type) => authorizationStatusFor(type));

/** Whether both may be written: one without the other leaves saving off. */
const mayWrite = () => writeStatus().every((status) => status === AuthorizationStatus.sharingAuthorized);

/**
 * Turns saving on, asking Apple Health for the two write permissions if it hasn't given them; true once it's on.
 * Refused, it stays off. HealthKit asks about each only once, so after a refusal it shows nothing and the answer
 * is 'denied': they can only be given in the Health app.
 */
export async function turnOnHealthWrite(db: Db): Promise<boolean | 'denied'> {
  if (!isHealthDataAvailable()) return false;
  if (!mayWrite()) {
    const before = writeStatus();
    const refusedBefore = before.some((status) => status === AuthorizationStatus.sharingDenied);
    if (before.some((status) => status === AuthorizationStatus.notDetermined)) await requestAuthorization({ toShare });
    if (!mayWrite()) return refusedBefore ? 'denied' : false;
  }
  await startHealthWrite(db);
  writeHealth(db);
  return true;
}

// One save at a time. Asking while one runs runs another straight after, for what changed meanwhile.
let running: Promise<void> | null = null;
let again = false;

/**
 * Saves what's waiting to Apple Health, if saving is on. It never throws: what couldn't be saved goes on
 * waiting, for the next change or the next time the app comes back.
 */
export function writeHealth(db: Db): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await save(db).catch((error) => console.warn('Could not save to Apple Health', error));
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function save(db: Db): Promise<void> {
  if (!(await getSettings(db)).health_write) return;
  if (!isHealthDataAvailable()) return;
  if (!mayWrite()) {
    // Taken away in the Health app since: the switch says so, and turning it on explains where to give it back.
    await updateSetting(db, 'health_write', false);
    return;
  }
  for (;;) {
    const changes = await getHealthChanges(db);
    if (!changes) return;
    await put(WorkoutTypeIdentifier, planHealthWrites(changes.workouts, workoutSample), saveWorkout);
    await put(BODY_MASS, planHealthWrites(changes.weights, weightSample), saveWeight);
    await clearHealthChanges(db, changes.last);
  }
}

// Health Connect's strength training session; no energy, distance or title, as none is written there either.
const saveWorkout = (sample: WorkoutSample) =>
  saveWorkoutSample(
    WorkoutActivityType.traditionalStrengthTraining,
    [],
    sample.start,
    sample.end,
    undefined,
    sample.metadata,
  );

const saveWeight = (sample: WeightSample) =>
  saveQuantitySample(BODY_MASS, 'kg', sample.kg, sample.at, sample.at, sample.metadata);

/** Deletes what this app saved under a row's id; only this app's own samples can be. */
const deleteById = (type: (typeof toShare)[number], id: string) =>
  deleteObjects(type, { metadata: { withMetadataKey: 'HKSyncIdentifier', value: id } });

/**
 * Saves and removes one type of sample, one at a time, as HealthKit saves them. A save under an id already there
 * replaces it when its version, the row's `updated_at`, is higher.
 */
async function put<S extends { id: string }>(
  type: (typeof toShare)[number],
  { write, remove }: HealthPlan<S>,
  saveOne: (sample: S) => Promise<unknown>,
) {
  for (const sample of write) {
    try {
      await saveOne(sample);
    } catch (error) {
      // HealthKit doesn't say what a save with the same version as what's there does, as when saving is turned on
      // again over what it saved before. Taken away first, it goes in either way. Anything else fails again.
      await deleteById(type, sample.id).catch(() => {});
      await saveOne(sample).catch(() => Promise.reject(error));
    }
  }
  for (const sample of remove) {
    try {
      await deleteById(type, sample.id);
    } catch {
      // Done as Health Connect needs, in case HealthKit also refuses to delete what isn't there, such as one
      // deleted on another phone that this one never saved. Saved first, it's there to delete.
      await saveOne(sample);
      await deleteById(type, sample.id);
    }
  }
}
