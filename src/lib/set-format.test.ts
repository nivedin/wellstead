/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatSet, parseDuration, parseNumber, setFields, setLabels, supersetLabels } from './set-format';

describe('set format', () => {
  it('formats sets by kind', () => {
    assert.equal(formatSet({ weight_kg: 80, reps: 5, seconds: null }, 'weight_reps', 'kg'), '80 × 5');
    assert.equal(formatSet({ weight_kg: 10, reps: 8, seconds: null }, 'bodyweight_reps', 'kg'), '+10 × 8');
    assert.equal(formatSet({ weight_kg: -20, reps: 8, seconds: null }, 'bodyweight_reps', 'kg'), '-20 × 8');
    assert.equal(formatSet({ weight_kg: null, reps: 12, seconds: null }, 'bodyweight_reps', 'kg'), '12 reps');
    assert.equal(formatSet({ weight_kg: null, reps: null, seconds: 90 }, 'duration', 'kg'), '1:30');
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
