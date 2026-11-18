import { sessionRecord, weightRecord, type HealthWeight, type HealthWorkout } from './health-records';

/**
 * HealthKit's raw metadata keys (`HKMetadataKeySyncIdentifier` and `HKMetadataKeySyncVersion`). A sample saved
 * under the same sync id replaces one with a lower version, so writing a row again replaces what was written.
 */
type SyncMetadata = { HKSyncIdentifier: string; HKSyncVersion: number };

/** A workout as Apple Health is told it: a strength training workout, from start to end. */
export type WorkoutSample = { id: string; start: Date; end: Date; metadata: SyncMetadata };

/** A body weight as Apple Health is told it: kg at a moment, entered by hand. */
export type WeightSample = {
  id: string;
  kg: number;
  at: Date;
  metadata: SyncMetadata & { HKWasUserEntered: true };
};

const syncMetadata = (row: { id: string; updated_at: number }): SyncMetadata => ({
  HKSyncIdentifier: row.id,
  HKSyncVersion: row.updated_at,
});

// Built from Health Connect's records, so the two take and leave out the same rows, with the same times.

/** A workout as a HealthKit workout, or null for one that can't be written. */
export function workoutSample(workout: HealthWorkout): WorkoutSample | null {
  const session = sessionRecord(workout);
  if (!session) return null;
  return {
    id: workout.id,
    start: new Date(session.startTime),
    end: new Date(session.endTime),
    metadata: syncMetadata(workout),
  };
}

/** A body weight as a HealthKit body mass sample, or null for one that can't be written. */
export function weightSample(weight: HealthWeight): WeightSample | null {
  const record = weightRecord(weight);
  if (!record) return null;
  return {
    id: weight.id,
    kg: weight.kg,
    at: new Date(record.time),
    metadata: { ...syncMetadata(weight), HKWasUserEntered: true },
  };
}
