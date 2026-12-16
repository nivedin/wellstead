import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay } from './days';
import { changeWindow, formatWeightChange, weightChange } from './weight-change';

const today = startOfDay(new Date(2026, 10, 5, 12).getTime());
const entry = (daysAgo: number, kg: number) => ({ kg, logged_at: addDays(today, -daysAgo) + 8 * 3_600_000 });

describe('weightChange', () => {
  it('needs two weights', () => {
    assert.equal(weightChange([], 30), null);
    assert.equal(weightChange([entry(0, 80)], 30), null);
  });

  it('compares with the closest weight from at least that long ago', () => {
    const entries = [entry(0, 80), entry(10, 81), entry(29, 83), entry(30, 84), entry(40, 90)];
    assert.equal(weightChange(entries, 30), -4);
  });

  it('falls back to the oldest weight when none is that old', () => {
    assert.equal(weightChange([entry(0, 80.5), entry(5, 81), entry(12, 82)], 30), -1.5);
  });

  it('counts from the latest weight, not from today', () => {
    assert.equal(weightChange([entry(50, 80), entry(80, 82)], 30), -2);
  });
});

describe('changeWindow', () => {
  it('runs from the weight the change counts from to the latest, oldest first', () => {
    const entries = [entry(0, 80), entry(10, 81), entry(29, 83), entry(30, 84), entry(40, 90)];
    assert.deepEqual(changeWindow(entries, 30).map((e) => e.kg), [84, 83, 81, 80]);
    assert.deepEqual(changeWindow([entry(0, 80.5), entry(12, 82)], 30).map((e) => e.kg), [82, 80.5]);
    assert.deepEqual(changeWindow([], 30), []);
  });
});

describe('formatWeightChange', () => {
  it('signs a change and converts it', () => {
    assert.equal(formatWeightChange(1.2, 'kg'), '+1.2 kg');
    assert.equal(formatWeightChange(-0.5, 'kg'), '−0.5 kg');
    assert.equal(formatWeightChange(0, 'kg'), '0 kg');
    assert.equal(formatWeightChange(-1, 'lb'), '−2.2 lb');
  });
});
