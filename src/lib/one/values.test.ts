/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { fieldText, filledFrom, platesShown, stepped, typedText, typedValue } from './values';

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

describe('stepped', () => {
  it('goes to the next step, from nothing too', () => {
    assert.deepEqual(stepped('weight', { ...none, weight_kg: 80 }, 1, 'kg', bench), { weight_kg: 82.5 });
    assert.deepEqual(stepped('weight', { ...none, weight_kg: 81 }, -1, 'kg', bench), { weight_kg: 80 });
    assert.deepEqual(stepped('weight', none, -1, 'kg', bench), { weight_kg: 0 });
    assert.deepEqual(stepped('reps', { ...none, reps: 8 }, 1, 'kg', bench), { reps: 9 });
    assert.deepEqual(stepped('reps', none, -1, 'kg', bench), { reps: 0 });
    assert.deepEqual(stepped('time', { ...none, seconds: 58 }, 1, 'kg', plank), { seconds: 60 });
  });

  it('steps pounds by five', () => {
    const { weight_kg } = stepped('weight', { ...none, weight_kg: 61.23496995 }, 1, 'lb', bench);
    assert.equal(typedText('weight', { ...none, weight_kg: weight_kg! }, 'lb', bench), '140');
  });

  it('takes added weight below zero, and help only to none', () => {
    assert.deepEqual(stepped('weight', { ...none, weight_kg: 0 }, -1, 'kg', pullUp), { weight_kg: -2.5 });
    // 20 kg of help, a step more and a step less.
    assert.deepEqual(stepped('weight', { ...none, weight_kg: -20 }, 1, 'kg', assisted), { weight_kg: -22.5 });
    assert.deepEqual(stepped('weight', { ...none, weight_kg: -2.5 }, -1, 'kg', assisted), { weight_kg: 0 });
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
