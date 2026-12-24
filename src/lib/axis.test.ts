/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { axisTicks, rangeTicks } from './axis';

describe('axisTicks', () => {
  it('fits the highest value in four round steps', () => {
    assert.deepEqual(axisTicks(110), [0, 30, 60, 90, 120]);
    assert.deepEqual(axisTicks(7), [0, 2, 4, 6, 8]);
    assert.deepEqual(axisTicks(5200), [0, 1500, 3000, 4500, 6000]);
  });

  it('keeps steps under one exact, so hours read 0.6h and not 0.6000000000000001h', () => {
    assert.deepEqual(axisTicks(2.2), [0, 0.6, 1.2, 1.8, 2.4]);
    assert.deepEqual(axisTicks(1.8), [0, 0.5, 1, 1.5, 2]);
    assert.deepEqual(axisTicks(0.5), [0, 0.15, 0.3, 0.45, 0.6]);
    assert.deepEqual(axisTicks(0.05), [0, 0.015, 0.03, 0.045, 0.06]);
    for (let tenths = 1; tenths <= 400; tenths++) {
      for (const tick of axisTicks(tenths / 10)) {
        assert.ok(String(tick).length <= 5, `${tenths / 10} gave ${tick}`);
      }
    }
  });

  it('always reaches the highest value', () => {
    for (const highest of [0.07, 0.3, 0.999, 1, 2.8, 9.3, 10, 99, 1000, 123456]) {
      const ticks = axisTicks(highest);
      assert.equal(ticks.length, 5);
      assert.ok(ticks[4] >= highest, `${highest} is above ${ticks[4]}`);
    }
  });

  it('has an axis with nothing to show', () => {
    assert.deepEqual(axisTicks(0), [0, 1, 2, 3, 4]);
  });
});

describe('rangeTicks', () => {
  it('spans the values in round steps that needn’t start at 0', () => {
    assert.deepEqual(rangeTicks(76, 94), [75, 90, 105]);
    const ticks = rangeTicks(1800, 2610);
    assert.ok(ticks[0] <= 1800 && ticks[2] >= 2610, String(ticks));
  });

  it('puts a flat line between two steps, whatever its value', () => {
    for (const value of [80, 151.66666, 0.3, 2050]) {
      const ticks = rangeTicks(value, value);
      assert.equal(new Set(ticks).size, 3, String(ticks));
      assert.ok(ticks[0] < value && ticks[2] > value, String(ticks));
    }
  });
});
