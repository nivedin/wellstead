import type { ExerciseSessionRecord, WeightRecord } from 'react-native-health-connect';

/** A finished workout, as much of it as Health Connect is told. */
export type HealthWorkout = {
  id: string;
  name: string;
  started_at: number;
  ended_at: number | null;
  updated_at: number;
  deleted_at: number | null;
};

/** A day's body weight. */
export type HealthWeight = {
  id: string;
  kg: number;
  logged_at: number;
  updated_at: number;
  deleted_at: number | null;
};

// Health Connect's numbers for `ExerciseType.STRENGTH_TRAINING` and two of `RecordingMethod`. The
// library's own constants come with its native module, which tests don't have.
const STRENGTH_TRAINING = 70;
const ACTIVELY_RECORDED = 1;
const MANUAL_ENTRY = 3;

/** The heaviest weight Health Connect takes. */
const MAX_KG = 1000;

/** A time a `Date` can hold: anything else can't be written as text. */
const isTime = (at: number) => Number.isFinite(at) && Math.abs(at) <= 8.64e15;
const iso = (at: number) => new Date(at).toISOString();

/**
 * Each record carries its row's id, so writing the row again replaces what was written, and its
 * `updated_at` as the version: Health Connect keeps whichever copy has the higher one.
 */
const metadata = (row: { id: string; updated_at: number }, recordingMethod: number) => ({
  clientRecordId: row.id,
  clientRecordVersion: row.updated_at,
  recordingMethod,
});

/** A workout as a strength training session, or null for one that can't be written. */
export function sessionRecord(workout: HealthWorkout): ExerciseSessionRecord | null {
  const { started_at, ended_at } = workout;
  if (ended_at === null || !isTime(started_at) || !isTime(ended_at)) return null;
  return {
    recordType: 'ExerciseSession',
    exerciseType: STRENGTH_TRAINING,
    title: workout.name,
    startTime: iso(started_at),
    // A session must end after it starts, which one corrected to no time at all doesn't.
    endTime: iso(Math.max(ended_at, started_at + 1000)),
    metadata: metadata(workout, ACTIVELY_RECORDED),
  };
}

/** A body weight, or null for one that can't be written. */
export function weightRecord(weight: HealthWeight): WeightRecord | null {
  if (!isTime(weight.logged_at) || !(weight.kg > 0 && weight.kg <= MAX_KG)) return null;
  return {
    recordType: 'Weight',
    time: iso(weight.logged_at),
    weight: { value: weight.kg, unit: 'kilograms' },
    metadata: metadata(weight, MANUAL_ENTRY),
  };
}

/** Records to write, and records to take away: of rows since deleted. */
export type HealthPlan<R> = { write: R[]; remove: R[] };

/**
 * Sorts changed rows into what to write and what to remove. A removal keeps its record, as Health
 * Connect may need it written before it can be deleted. Rows that can't be written are left out.
 */
export function planHealthWrites<T extends { deleted_at: number | null }, R>(
  rows: T[],
  record: (row: T) => R | null,
): HealthPlan<R> {
  const plan: HealthPlan<R> = { write: [], remove: [] };
  for (const row of rows) {
    const made = record(row);
    if (made) (row.deleted_at === null ? plan.write : plan.remove).push(made);
  }
  return plan;
}

/** `list` in pieces of at most `size`, as Health Connect takes only so many records at once. */
export function chunks<T>(list: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}
