/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  chunks,
  heartId,
  heartRecord,
  planHealthWrites,
  sessionRecord,
  weightRecord,
  type HealthWorkout,
} from './health-records';

const start = Date.UTC(2026, 10, 5, 17, 0);
const workout: HealthWorkout = {
  id: 'w1',
  name: 'Push',
  started_at: start,
  ended_at: start + 3_600_000,
  updated_at: start + 3_600_500,
  deleted_at: null,
};

describe('sessionRecord', () => {
  it('is a strength training session with the workout’s name and times, under its id', () => {
    assert.deepEqual(sessionRecord(workout), {
      recordType: 'ExerciseSession',
      exerciseType: 70,
      title: 'Push',
      startTime: '2026-11-05T17:00:00.000Z',
      endTime: '2026-11-05T18:00:00.000Z',
      metadata: { clientRecordId: 'w1', clientRecordVersion: start + 3_600_500, recordingMethod: 1 },
    });
  });

  it('carries a later version after an edit, so it replaces what was written', () => {
    const edited = sessionRecord({ ...workout, name: 'Push A', updated_at: workout.updated_at + 1 })!;
    assert.equal(edited.metadata!.clientRecordId, 'w1');
    assert.ok(edited.metadata!.clientRecordVersion! > sessionRecord(workout)!.metadata!.clientRecordVersion!);
  });

  it('ends after it starts, even corrected to no time at all', () => {
    assert.equal(sessionRecord({ ...workout, ended_at: start })!.endTime, '2026-11-05T17:00:01.000Z');
  });

  it('is nothing for a workout still in progress, or with a time that isn’t one', () => {
    assert.equal(sessionRecord({ ...workout, ended_at: null }), null);
    assert.equal(sessionRecord({ ...workout, started_at: NaN }), null);
  });
});

describe('weightRecord', () => {
  const weight = { id: 'b1', kg: 72.4, logged_at: start, updated_at: start + 5, deleted_at: null };

  it('is the weight in kg at the time it was logged, under its id', () => {
    assert.deepEqual(weightRecord(weight), {
      recordType: 'Weight',
      time: '2026-11-05T17:00:00.000Z',
      weight: { value: 72.4, unit: 'kilograms' },
      metadata: { clientRecordId: 'b1', clientRecordVersion: start + 5, recordingMethod: 3 },
    });
  });

  it('is nothing for a weight Health Connect wouldn’t take', () => {
    assert.equal(weightRecord({ ...weight, kg: 0 }), null);
    assert.equal(weightRecord({ ...weight, kg: 1200 }), null);
  });
});

describe('planHealthWrites', () => {
  it('writes live rows, removes deleted ones, and leaves out what can’t be written', () => {
    const plan = planHealthWrites(
      [
        workout,
        { ...workout, id: 'w2', deleted_at: start + 9 },
        { ...workout, id: 'w3', ended_at: null },
        { ...workout, id: 'w4', ended_at: null, deleted_at: start + 9 },
      ],
      sessionRecord,
    );
    assert.deepEqual(
      plan.write.map((r) => r.metadata!.clientRecordId),
      ['w1'],
    );
    assert.deepEqual(
      plan.remove.map((r) => r.metadata!.clientRecordId),
      ['w2'],
    );
  });
});

describe('chunks', () => {
  it('cuts a list into pieces, and nothing into none', () => {
    assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
    assert.deepEqual(chunks([], 2), []);
  });
});

describe('heartRecord', () => {
  const heart: [number, number][] = [
    [start - 5000, 99],
    [start, 110],
    [start + 5000, 121.4],
    [start + 3_600_000, 130],
    [start + 3_600_005, 140],
  ];

  it('is the heart rate within the workout’s times, as one series a watch measured, under its own id', () => {
    assert.deepEqual(heartRecord({ ...workout, heart }), {
      recordType: 'HeartRate',
      startTime: '2026-11-05T17:00:00.000Z',
      endTime: '2026-11-05T18:00:01.000Z',
      samples: [
        { time: '2026-11-05T17:00:00.000Z', beatsPerMinute: 110 },
        { time: '2026-11-05T17:00:05.000Z', beatsPerMinute: 121 },
        { time: '2026-11-05T18:00:00.000Z', beatsPerMinute: 130 },
      ],
      metadata: {
        clientRecordId: 'w1/heart',
        clientRecordVersion: start + 3_600_500,
        recordingMethod: 1,
        device: { type: 1 },
      },
    });
    assert.equal(heartId('w1'), 'w1/heart');
  });

  it('is nothing without a reading within the workout’s times, or without heart rate', () => {
    assert.equal(heartRecord({ ...workout, heart: [[start - 5000, 99]] }), null);
    assert.equal(heartRecord({ ...workout, heart: null }), null);
    assert.equal(heartRecord(workout), null);
    assert.equal(heartRecord({ ...workout, ended_at: null, heart }), null);
  });
});
