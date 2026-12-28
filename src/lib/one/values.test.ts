/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { fieldText, filledFrom, platesShown, typedValue } from './values';

const bench = { name: 'Bench Press (Barbell)', kind: 'weight_reps', equipment: 'barbell' } as const;
const pullUp = { name: 'Pull-Up', kind: 'bodyweight_reps', equipment: 'bodyweight' } as const;
const assisted = { name: 'Pull-Up (Assisted)', kind: 'bodyweight_reps', equipment: 'machine' } as const;
const plank = { name: 'Plank', kind: 'duration', equipment: 'bodyweight' } as const;
const none = { weight_kg: null, reps: null, seconds: null };

describe('filledFrom', () => {
  it("takes last time's only where the set has none", () => {
    const last = { weight_kg: 77.5, reps: 8, seconds: null };
    assert.deepEqual(filledFrom({ ...none, weight_kg: 80 }, last), { weight_kg: 80, reps: 8, seconds: null });
    assert.deepEqual(filledFrom(none, undefined), none);
  });
});

describe('typedValue', () => {
  it('reads what was typed, and nothing as no value', () => {
    assert.deepEqual(typedValue('weight', '82.5', 'kg', bench), { weight_kg: 82.5 });
    assert.deepEqual(typedValue('weight', '', 'kg', bench), { weight_kg: null });
    assert.deepEqual(typedValue('reps', '8', 'kg', bench), { reps: 8 });
    assert.deepEqual(typedValue('time', '1:30', 'kg', plank), { seconds: 90 });
  });
});

describe('fieldText', () => {
  it('names the value', () => {
    assert.equal(fieldText('weight', { ...none, weight_kg: 80 }, 'kg', bench), '80 kg');
    assert.equal(fieldText('weight', { ...none, weight_kg: -20 }, 'kg', assisted), '−20 kg');
    assert.equal(fieldText('weight', { ...none, weight_kg: -5 }, 'kg', pullUp), '−5 kg');
    assert.equal(fieldText('reps', { ...none, reps: 1 }, 'kg', bench), '1 rep');
    assert.equal(fieldText('time', none, 'kg', plank), '0:00');
  });
});

describe('platesShown', () => {
  it('loads what makes the weight, or the most under it', () => {
    assert.deepEqual(platesShown(bench, 80, 'kg'), [25, 5]);
    assert.deepEqual(platesShown(bench, 81, 'kg'), [25, 5]);
    assert.deepEqual(platesShown(bench, 20, 'kg'), []);
    assert.deepEqual(platesShown(bench, 7.5, 'kg'), []);
    assert.deepEqual(platesShown(bench, 187, 'lb'), [45, 25]);
  });
});
