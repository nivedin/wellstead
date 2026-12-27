import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PastedExercise } from './ai-protocol';
import { dose, writtenName } from './copied-text';

test('searches by the name written, without its number, sets or reps', () => {
  const names = {
    'Row 4x8': 'Row',
    '2. BB Row 4 × 8': 'BB Row',
    'A1) Incline DB: 3 sets of 10': 'Incline DB',
    'Bench (5 x 5)': 'Bench',
    'Leg Press - 12 reps': 'Leg Press',
    '45 Degree Leg Press': '45 Degree Leg Press',
    'Squat': 'Squat',
    '5x5': '5x5',
  };
  for (const [line, name] of Object.entries(names)) assert.equal(writtenName(line), name);
});

const set = { tag: 'normal' as const, reps: 8, reps_high: null, weight_kg: null, seconds: null, percent: null };
const read = (sets: PastedExercise['sets']): PastedExercise => ({
  line: 'Row',
  exercise: null,
  sets,
  rest_seconds: null,
  superset: null,
  note: null,
  doubt: null,
});

test('says the sets and reps, and only the sets when no reps were written', () => {
  assert.equal(dose(read([set, set, set]), null, 'kg'), '3 × 8');
  assert.equal(dose(read([{ ...set, reps: 12 }, { ...set, reps: 10 }]), null, 'kg'), '12, 10');
  assert.equal(dose(read([{ ...set, reps: null }]), null, 'kg'), '1 set');
  assert.equal(dose(read([{ ...set, reps: null }, { ...set, reps: null }]), null, 'kg'), '2 sets');
});

test('gives a weight its unit, unless that is said apart', () => {
  const heavy = read([{ ...set, weight_kg: 100 }]);
  assert.equal(dose(heavy, { kind: 'weight_reps' }, 'kg'), '1 × 8 · 100 kg');
  assert.equal(dose(heavy, { kind: 'weight_reps' }, 'kg', false), '1 × 8');
});
