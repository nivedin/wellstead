/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { WorkoutDetail } from '@/db/workouts';

import { spokenValues, voiceTarget } from './voice-set';

const set = (id: string, completed_at: number | null = null) => ({ id, completed_at }) as WorkoutDetail['exercises'][number]['sets'][number];
const workout = (...exercises: ReturnType<typeof set>[][]) =>
  ({ exercises: exercises.map((sets, i) => ({ id: `e${i}`, sets })) }) as unknown as WorkoutDetail;

describe('voiceTarget', () => {
  it('takes the first unchecked set in the workout when none is checked', () => {
    assert.equal(voiceTarget(workout([set('a'), set('b')], [set('c')]))?.set.id, 'a');
  });

  it('takes the set after the one checked last, across exercises', () => {
    assert.equal(voiceTarget(workout([set('a', 1), set('b', 2)], [set('c')]))?.set.id, 'c');
    // Checked out of order: after the latest check, not the last checked row.
    assert.equal(voiceTarget(workout([set('a'), set('b', 5)], [set('c', 3), set('d')]))?.set.id, 'd');
  });

  it('goes back to the first unchecked set when everything after the last check is done', () => {
    assert.equal(voiceTarget(workout([set('a'), set('b', 1)], [set('c', 2)]))?.set.id, 'a');
    assert.equal(voiceTarget(workout([set('a', 1)])), null);
  });
});

describe('spokenValues', () => {
  const spoken = (weight: number | null, unit: 'kg' | 'lb' | null, reps: number | null, seconds: number | null = null) => ({
    weight,
    unit,
    reps,
    seconds,
  });
  const barbell = { kind: 'weight_reps', equipment: 'barbell' } as const;

  it('takes the weight in the unit said, or the exercise’s own', () => {
    assert.deepEqual(spokenValues(spoken(80, null, 8), barbell, 'kg'), { weight_kg: 80, reps: 8 });
    assert.deepEqual(spokenValues(spoken(100, 'lb', 5), barbell, 'kg'), { weight_kg: 45.359237, reps: 5 });
    assert.deepEqual(spokenValues(spoken(100, null, 5), barbell, 'lb'), { weight_kg: 45.359237, reps: 5 });
    assert.deepEqual(spokenValues(spoken(null, null, 12), barbell, 'kg'), { reps: 12 });
  });

  it('stores an assisted exercise’s help below zero', () => {
    assert.deepEqual(spokenValues(spoken(20, 'kg', 8), { kind: 'bodyweight_reps', equipment: 'machine' }, 'kg'), {
      weight_kg: -20,
      reps: 8,
    });
  });

  it('takes only a time for a timed exercise', () => {
    const plank = { kind: 'duration', equipment: 'bodyweight' } as const;
    assert.deepEqual(spokenValues(spoken(null, null, null, 45), plank, 'kg'), { seconds: 45 });
    assert.equal(spokenValues(spoken(80, 'kg', 8), plank, 'kg'), null);
    assert.equal(spokenValues(spoken(null, null, null, 45), barbell, 'kg'), null);
  });
});
