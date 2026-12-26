/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { platesLine, platesPerSide, warmupSets } from './plates';

const lb = 0.45359237;
const bench = { name: 'Bench Press (Barbell)', equipment: 'barbell' as const };
const curl = { name: 'Bicep Curl (Dumbbell)', equipment: 'dumbbell' as const };

describe('platesPerSide', () => {
  it('loads each side of a 20 kg bar, largest plates first', () => {
    assert.deepEqual(platesPerSide(bench, 80, 'kg'), [25, 5]);
    assert.deepEqual(platesPerSide(bench, 70, 'kg'), [25]);
    assert.deepEqual(platesPerSide(bench, 142.5, 'kg'), [25, 25, 10, 1.25]);
  });

  it('loads a 45 lb bar in pounds', () => {
    assert.deepEqual(platesPerSide(bench, 135, 'lb'), [45]);
    assert.deepEqual(platesPerSide(bench, 225, 'lb'), [45, 45]);
    assert.deepEqual(platesPerSide(bench, 190, 'lb'), [45, 25, 2.5]);
  });

  it('says nothing at the bar or under it', () => {
    assert.equal(platesPerSide(bench, 20, 'kg'), null);
    assert.equal(platesPerSide(bench, 15, 'kg'), null);
    assert.equal(platesPerSide(bench, null, 'kg'), null);
  });

  it("says nothing for a weight the plates can't make", () => {
    assert.equal(platesPerSide(bench, 61, 'kg'), null);
    assert.equal(platesPerSide(bench, 137, 'lb'), null);
  });

  it("says nothing for other equipment or a bar whose weight isn't known", () => {
    assert.equal(platesPerSide(curl, 40, 'kg'), null);
    assert.equal(platesPerSide({ name: 'Bicep Curl (EZ Bar)', equipment: 'barbell' }, 40, 'kg'), null);
    assert.equal(platesPerSide({ name: 'Squat (Smith Machine)', equipment: 'barbell' }, 60, 'kg'), null);
    assert.equal(platesPerSide({ name: 'Deadlift (Trap Bar)', equipment: 'barbell' }, 100, 'kg'), null);
  });
});

describe('platesLine', () => {
  it('counts plates of one size together', () => {
    assert.equal(platesLine(bench, 80, 'kg'), 'Per side 25 · 5');
    assert.equal(platesLine(bench, 140, 'kg'), 'Per side 2 × 25 · 10');
    assert.equal(platesLine(bench, 20, 'kg'), null);
  });
});

describe('warmupSets', () => {
  it('is the bar on its own while no weight is known, and nothing for what has no bar', () => {
    assert.deepEqual(warmupSets({ name: 'Bench Press (Barbell)', equipment: 'barbell' }, null, 'kg'), [{ weight_kg: 20, reps: 10 }]);
    assert.deepEqual(warmupSets({ name: 'Bicep Curl (Dumbbell)', equipment: 'dumbbell' }, null, 'kg'), []);
  });

  const shown = (sets: { weight_kg: number; reps: number }[], per = 1) =>
    sets.map((s) => `${Math.round((s.weight_kg / per) * 100) / 100}x${s.reps}`);

  it('ramps to a barbell lift in 2.5 kg jumps', () => {
    assert.deepEqual(shown(warmupSets(bench, 100, 'kg')), ['50x8', '70x5', '85x3']);
    assert.deepEqual(shown(warmupSets(bench, 62.5, 'kg')), ['32.5x8', '45x5', '52.5x3']);
  });

  it('never goes under the bar, and drops a set that would repeat', () => {
    assert.deepEqual(shown(warmupSets(bench, 30, 'kg')), ['20x8', '25x3']);
    assert.deepEqual(shown(warmupSets(bench, 22.5, 'kg')), ['20x8']);
    assert.deepEqual(shown(warmupSets(bench, 20, 'kg')), []);
  });

  it('moves machines in their own jumps, and works in pounds', () => {
    assert.deepEqual(shown(warmupSets({ name: 'Leg Press (Machine)', equipment: 'machine' }, 100, 'kg')), [
      '50x8',
      '70x5',
      '85x3',
    ]);
    assert.deepEqual(shown(warmupSets({ name: 'Leg Press (Machine)', equipment: 'machine' }, 40, 'kg')), [
      '20x8',
      '30x5',
      '35x3',
    ]);
    assert.deepEqual(shown(warmupSets(bench, 225 * lb, 'lb'), lb), ['115x8', '160x5', '190x3']);
  });

  it('leaves light dumbbells with what fits under the working weight', () => {
    assert.deepEqual(shown(warmupSets(curl, 10, 'kg')), ['5x8', '7.5x5']);
    assert.deepEqual(shown(warmupSets(curl, 2.5, 'kg')), []);
  });
});
