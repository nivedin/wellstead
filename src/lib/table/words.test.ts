import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Exercise, SetValues } from '@/db/types';

import { platesText, stepBy, valuesOf } from './words';

type Lift = Pick<Exercise, 'name' | 'kind' | 'equipment'>;
const bench: Lift = { name: 'Bench Press (Barbell)', kind: 'weight_reps', equipment: 'barbell' };
const pullUp: Lift = { name: 'Pull-Up', kind: 'bodyweight_reps', equipment: 'bodyweight' };
const assisted: Lift = { name: 'Pull-Up (Assisted)', kind: 'bodyweight_reps', equipment: 'machine' };
const plank: Lift = { name: 'Plank', kind: 'duration', equipment: 'bodyweight' };
const values = (weight_kg: number | null, reps: number | null, seconds: number | null = null): SetValues => ({ weight_kg, reps, seconds });

test('the plates are said for a straight bar that can be loaded so', () => {
  assert.equal(platesText(bench, 80, 'kg'), '25 + 5');
  assert.equal(platesText(bench, 82.5, 'kg'), '25 + 5 + 1.25');
  assert.equal(platesText(bench, 20, 'kg'), '');
  assert.equal(platesText(bench, 17.5, 'kg'), null);
  assert.equal(platesText(bench, 81, 'kg'), null);
  assert.equal(platesText(bench, 245, 'kg'), '4 × 25 + 10 + 2.5');
  assert.equal(platesText(bench, 225, 'lb'), '45 + 45');
  assert.equal(platesText({ name: 'Curl (EZ Bar)', equipment: 'barbell' }, 40, 'kg'), null);
});

test('a step goes to the next number the equipment has', () => {
  const machine: Lift = { name: 'Leg Press', kind: 'weight_reps', equipment: 'machine' };
  assert.deepEqual(stepBy('weight', values(80, 8), 1, 'kg', bench), { weight_kg: 82.5 });
  assert.deepEqual(stepBy('weight', values(42.5, 8), 1, 'kg', machine), { weight_kg: 45 });
  assert.deepEqual(stepBy('weight', values(42.5, 8), -1, 'kg', machine), { weight_kg: 40 });
  assert.equal(stepBy('weight', values(0, 8), -1, 'kg', bench), null);
  assert.equal(stepBy('weight', values(null, 8), -1, 'kg', bench), null);
  assert.deepEqual(stepBy('reps', values(80, null), 1, 'kg', bench), { reps: 1 });
  assert.equal(stepBy('reps', values(80, 0), -1, 'kg', bench), null);
  assert.deepEqual(stepBy('weight', values(null, 8), -1, 'kg', pullUp), { weight_kg: -2.5 });
  // More help is a larger number, stored further below zero.
  assert.deepEqual(stepBy('weight', values(-20, 8), 1, 'kg', assisted), { weight_kg: -25 });
  assert.deepEqual(stepBy('weight', values(-5, 8), -1, 'kg', assisted), { weight_kg: 0 });
  assert.equal(stepBy('weight', values(0, 8), -1, 'kg', assisted), null);
  const kettlebell: Lift = { name: 'Kettlebell Swing', kind: 'weight_reps', equipment: 'kettlebell' };
  assert.deepEqual(stepBy('weight', values(16, 8), 1, 'kg', kettlebell), { weight_kg: 20 });
  const lb = stepBy('weight', values(62.5, 8), 1, 'lb', bench)!.weight_kg!;
  assert.ok(Math.abs(lb / 0.45359237 - 140) < 1e-6);
});

test('a time goes by 5 seconds, from half a minute when there was none', () => {
  assert.deepEqual(stepBy('time', values(null, null), 1, 'kg', plank), { seconds: 30 });
  assert.equal(stepBy('time', values(null, null), -1, 'kg', plank), null);
  assert.deepEqual(stepBy('time', values(null, null, 62), 1, 'kg', plank), { seconds: 65 });
  assert.equal(stepBy('time', values(null, null, 5), -1, 'kg', plank), null);
});

test('a set logs its own numbers, then what is being changed, then last time’s', () => {
  assert.deepEqual(valuesOf(values(80, null), { weight_kg: 82.5 }, values(75, 9)), values(82.5, 9));
  assert.deepEqual(valuesOf(values(null, null), {}, undefined), values(null, null));
});
