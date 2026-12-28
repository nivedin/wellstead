/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatSet,
  formatSetWithUnit,
  formatToDo,
  formatToDoWithUnit,
  hasValues,
  isAssisted,
  parseDuration,
  parseNumber,
  setFields,
  setLabels,
  supersetLabels,
  weightFieldText,
  weightFromField,
} from './set-format';

describe('set format', () => {
  it('formats sets by kind', () => {
    assert.equal(formatSet({ weight_kg: 80, reps: 5, seconds: null }, 'weight_reps', 'kg'), '80 × 5');
    assert.equal(formatSet({ weight_kg: 10, reps: 8, seconds: null }, 'bodyweight_reps', 'kg'), '+10 × 8');
    assert.equal(formatSet({ weight_kg: -20, reps: 8, seconds: null }, 'bodyweight_reps', 'kg'), '−20 × 8');
    const assisted = { weight_kg: -20, reps: 8, seconds: null };
    assert.equal(formatSetWithUnit(assisted, 'bodyweight_reps', 'kg'), '−20 kg × 8');
    assert.equal(formatSetWithUnit({ weight_kg: null, reps: 8, seconds: null }, 'weight_reps', 'kg'), '0 kg × 8');
    assert.equal(formatSetWithUnit({ weight_kg: null, reps: 8, seconds: null }, 'bodyweight_reps', 'kg'), '8 reps');
    assert.equal(formatSet({ weight_kg: null, reps: 12, seconds: null }, 'bodyweight_reps', 'kg'), '12 reps');
    assert.equal(formatSet({ weight_kg: null, reps: 1, seconds: null }, 'bodyweight_reps', 'kg'), '1 rep');
    assert.equal(formatSet({ weight_kg: null, reps: null, seconds: 90 }, 'duration', 'kg'), '1:30');
  });

  it('says a set still to be done by its reps alone until its weight is known, and one of no weight as that', () => {
    const toDo = (weight_kg: number | null) => ({ weight_kg, reps: 10, seconds: null });
    assert.equal(formatToDo(toDo(null), 'weight_reps', 'kg'), '10 reps');
    assert.equal(formatToDoWithUnit(toDo(null), 'weight_reps', 'lb'), '10 reps');
    assert.equal(formatToDoWithUnit(toDo(0), 'weight_reps', 'kg'), '0 kg × 10');
    assert.equal(formatToDoWithUnit(toDo(60), 'weight_reps', 'kg'), '60 kg × 10');
    assert.equal(formatToDoWithUnit(toDo(-20), 'bodyweight_reps', 'kg'), '−20 kg × 10');
    assert.equal(formatToDo({ weight_kg: null, reps: null, seconds: 90 }, 'duration', 'kg'), '1:30');
  });

  it('knows a set with nothing to show', () => {
    assert.equal(hasValues({ reps: null, seconds: null }, 'weight_reps'), false);
    assert.equal(hasValues({ reps: 8, seconds: null }, 'bodyweight_reps'), true);
    assert.equal(hasValues({ reps: 8, seconds: null }, 'duration'), false);
    assert.equal(hasValues({ reps: null, seconds: 30 }, 'duration'), true);
  });

  it('labels sets by tag', () => {
    const tags = ['warmup', 'normal', 'normal', 'drop', 'failure'] as const;
    assert.deepEqual(setLabels(tags.map((tag) => ({ tag }))), ['W', '1', '2', 'D', 'F']);
  });

  it('parses durations and decimals', () => {
    assert.equal(parseDuration('1:30'), 90);
    assert.equal(parseDuration('45'), 45);
    assert.equal(parseDuration('1:'), null);
    assert.equal(parseNumber('22,5'), 22.5);
    assert.equal(parseNumber(''), null);
    assert.equal(parseNumber('abc'), null);
  });

  it('labels supersets A1, A2, B1 in order', () => {
    const labels = supersetLabels([
      { id: 'a', superset_id: 'x' },
      { id: 'b', superset_id: null },
      { id: 'c', superset_id: 'x' },
      { id: 'd', superset_id: 'y' },
      { id: 'e', superset_id: 'y' },
    ]);
    assert.deepEqual(
      [...labels],
      [
        ['a', 'A1'],
        ['c', 'A2'],
        ['d', 'B1'],
        ['e', 'B2'],
      ],
    );
  });
});

describe('setFields', () => {
  const none = [{ weight_kg: null }];
  it('gives bodyweight work no weight unless it is assisted or carries some', () => {
    assert.deepEqual(setFields({ kind: 'bodyweight_reps', equipment: 'bodyweight' }, none), ['reps']);
    assert.deepEqual(setFields({ kind: 'bodyweight_reps', equipment: 'bodyweight' }, [{ weight_kg: 0 }]), ['reps']);
    assert.deepEqual(setFields({ kind: 'bodyweight_reps', equipment: 'bodyweight' }, [{ weight_kg: 10 }]), [
      'weight',
      'reps',
    ]);
    assert.deepEqual(setFields({ kind: 'bodyweight_reps', equipment: 'machine' }, none), ['weight', 'reps']);
  });

  it('gives weighted work both and timed work the time', () => {
    assert.deepEqual(setFields({ kind: 'weight_reps', equipment: 'barbell' }, none), ['weight', 'reps']);
    assert.deepEqual(setFields({ kind: 'duration', equipment: 'bodyweight' }, none), ['time']);
  });
});

describe('assisted weight', () => {
  it('is bodyweight work on a machine', () => {
    assert.equal(isAssisted({ kind: 'bodyweight_reps', equipment: 'machine' }), true);
    assert.equal(isAssisted({ kind: 'bodyweight_reps', equipment: 'bodyweight' }), false);
    assert.equal(isAssisted({ kind: 'weight_reps', equipment: 'machine' }), false);
  });

  it('stores what is typed as weight taken off', () => {
    assert.equal(weightFromField('30', 'kg', true), -30);
    assert.equal(weightFromField('0', 'kg', true), 0);
    assert.equal(weightFromField('', 'kg', true), null);
    assert.equal(weightFromField('30', 'kg', false), 30);
    assert.equal(weightFromField('-2.5', 'kg', false), -2.5);
  });

  it('shows the amount without its sign, so editing it again keeps it assisted', () => {
    assert.equal(weightFieldText(-30, 'kg', true), '30');
    assert.equal(weightFieldText(null, 'kg', true), '');
    assert.equal(weightFromField(weightFieldText(-30, 'kg', true), 'kg', true), -30);
    assert.equal(weightFieldText(-2.5, 'kg', false), '-2.5');
    assert.equal(weightFieldText(-20, 'lb', true), '44.1');
  });
});
