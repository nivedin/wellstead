/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { setChange, workChange, workMeasure, workText } from './set-change';

const lift = (weight_kg: number | null, reps: number) => ({ weight_kg, reps, seconds: null });
const hold = (seconds: number) => ({ weight_kg: null, reps: null, seconds });

describe('setChange', () => {
  it('says what a weight gained, in the unit it is shown in', () => {
    assert.deepEqual(setChange(lift(80, 8), lift(77.5, 8), 'weight_reps', 'kg'), { text: '+2.5 kg', better: true });
    assert.deepEqual(setChange(lift(102.0583, 5), lift(99.7903, 5), 'weight_reps', 'lb'), { text: '+5 lb', better: true });
    assert.deepEqual(setChange(lift(47.5, 7), lift(47.5, 6), 'weight_reps', 'kg'), { text: '+1 rep', better: true });
  });

  it('says both when the weight went up and the reps came down', () => {
    assert.deepEqual(setChange(lift(82.5, 6), lift(80, 8), 'weight_reps', 'kg'), {
      text: '+2.5 kg · −2 reps',
      better: false,
    });
    assert.equal(setChange(lift(100, 5), lift(80, 6), 'weight_reps', 'kg').better, true);
  });

  it('says so plainly when it was the same, less, or the first', () => {
    assert.deepEqual(setChange(lift(80, 8), lift(80, 8), 'weight_reps', 'kg'), { text: 'Same as last time', better: null });
    assert.deepEqual(setChange(lift(80, 7), lift(80, 8), 'weight_reps', 'kg'), { text: '−1 rep', better: false });
    assert.deepEqual(setChange(lift(80, 8), null, 'weight_reps', 'kg'), { text: 'First time', better: null });
  });

  it('reads bodyweight, assisted and timed work', () => {
    assert.equal(setChange(lift(null, 12), lift(null, 10), 'bodyweight_reps', 'kg').text, '+2 reps');
    // Less help from the machine is weight gained.
    assert.deepEqual(setChange(lift(-15, 8), lift(-20, 8), 'bodyweight_reps', 'kg'), { text: '+5 kg', better: true });
    assert.deepEqual(setChange(hold(75), hold(60), 'duration', 'kg'), { text: '+0:15', better: true });
  });
});

describe('workMeasure', () => {
  it('is weight, or without any reps, or without those time', () => {
    assert.equal(workMeasure({ volume: 10, reps: 5, seconds: 60 }), 'volume');
    assert.equal(workMeasure({ volume: 0, reps: 5, seconds: 60 }), 'reps');
    assert.equal(workMeasure({ volume: 0, reps: 0, seconds: 60 }), 'seconds');
  });
});

describe('workChange', () => {
  it('reads as what it measures', () => {
    assert.equal(workText(6840, 'volume', 'kg'), `${(6840).toLocaleString()} kg`);
    assert.deepEqual(workChange(6840, 6520, 'volume', 'kg'), { text: '+320 kg', better: true });
    assert.deepEqual(workChange(100, 112, 'reps', 'kg'), { text: '−12 reps', better: false });
    assert.deepEqual(workChange(75, 60, 'seconds', 'kg'), { text: '+0:15', better: true });
    assert.deepEqual(workChange(1000.2, 1000, 'volume', 'kg'), { text: 'Same as last time', better: null });
  });
});
