/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { planHealthWrites, type HealthWorkout } from './health-records';
import { weightSample, workoutSample } from './health-write-samples';

const start = Date.UTC(2026, 10, 5, 17, 0);
const workout: HealthWorkout = {
  id: 'w1',
  name: 'Push',
  started_at: start,
  ended_at: start + 3_600_000,
  updated_at: start + 3_600_500,
  deleted_at: null,
};

describe('workoutSample', () => {
  it('runs from the workout’s start to its end, under its id with its version', () => {
    assert.deepEqual(workoutSample(workout), {
      id: 'w1',
      start: new Date(start),
      end: new Date(start + 3_600_000),
      metadata: { HKSyncIdentifier: 'w1', HKSyncVersion: start + 3_600_500 },
    });
  });

  it('carries a later version after an edit, so it replaces what was saved', () => {
    const edited = workoutSample({ ...workout, updated_at: workout.updated_at + 1 })!;
    assert.equal(edited.metadata.HKSyncIdentifier, 'w1');
    assert.ok(edited.metadata.HKSyncVersion > workoutSample(workout)!.metadata.HKSyncVersion);
  });

  it('ends after it starts, even corrected to no time at all', () => {
    assert.deepEqual(workoutSample({ ...workout, ended_at: start })!.end, new Date(start + 1000));
  });

  it('is nothing for a workout still in progress, or with a time that isn’t one', () => {
    assert.equal(workoutSample({ ...workout, ended_at: null }), null);
    assert.equal(workoutSample({ ...workout, started_at: NaN }), null);
  });
});

describe('weightSample', () => {
  const weight = { id: 'b1', kg: 72.4, logged_at: start, updated_at: start + 5, deleted_at: null };

  it('is the weight in kg when it was logged, entered by hand, under its id with its version', () => {
    assert.deepEqual(weightSample(weight), {
      id: 'b1',
      kg: 72.4,
      at: new Date(start),
      metadata: { HKSyncIdentifier: 'b1', HKSyncVersion: start + 5, HKWasUserEntered: true },
    });
  });

  it('is nothing for a weight Health Connect wouldn’t take either', () => {
    assert.equal(weightSample({ ...weight, kg: 0 }), null);
    assert.equal(weightSample({ ...weight, kg: 1200 }), null);
    assert.equal(weightSample({ ...weight, logged_at: Infinity }), null);
  });
});

describe('planHealthWrites with HealthKit samples', () => {
  it('saves live rows and removes deleted ones, by id', () => {
    const plan = planHealthWrites(
      [workout, { ...workout, id: 'w2', deleted_at: start + 9 }, { ...workout, id: 'w3', ended_at: null }],
      workoutSample,
    );
    assert.deepEqual(
      plan.write.map((s) => s.id),
      ['w1'],
    );
    assert.deepEqual(
      plan.remove.map((s) => s.id),
      ['w2'],
    );
  });
});
