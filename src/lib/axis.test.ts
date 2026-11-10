/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { axisTicks } from './axis';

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
