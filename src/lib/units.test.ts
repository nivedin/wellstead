/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatDuration,
  formatHoursMinutes,
  formatWaterShort,
  formatWeight,
  fromDisplayWeight,
  toDisplayWeight,
  fromDisplayWater,
  glassMl,
  nearestWaterGoal,
  toDisplayWater,
} from './units';

describe('units', () => {
  it('round-trips pounds without drift', () => {
    for (const lb of [2.5, 45, 135, 225, 317.5]) {
      assert.equal(toDisplayWeight(fromDisplayWeight(lb, 'lb'), 'lb'), lb);
    }
  });

  it('formats without trailing zeros', () => {
    assert.equal(formatWeight(100, 'kg'), '100');
    assert.equal(formatWeight(22.5, 'kg'), '22.5');
    assert.equal(formatWeight(20, 'lb'), '44.1');
    assert.equal(formatWeight(21.25, 'kg'), '21.25');
  });

  it('formats durations', () => {
    assert.equal(formatDuration(0), '0:00');
    assert.equal(formatDuration(75), '1:15');
    assert.equal(formatDuration(3725), '1:02:05');
  });

  it('formats hours and minutes', () => {
    assert.equal(formatHoursMinutes(1500), '25min');
    assert.equal(formatHoursMinutes(5100), '1h 25min');
    assert.equal(formatHoursMinutes(3600), '1h');
  });

  it('shows water in ml with kg and fl oz with lb', () => {
    assert.equal(toDisplayWater(1250, 'kg'), 1250);
    assert.equal(toDisplayWater(glassMl('lb'), 'lb'), 8);
    assert.equal(glassMl('kg'), 250);
    assert.equal(Math.round(fromDisplayWater(16, 'lb')), 473);
  });

  it('shortens water to litres with kg, and keeps fl oz with lb', () => {
    assert.equal(formatWaterShort(0, 'kg'), '0 L');
    assert.equal(formatWaterShort(250, 'kg'), '0.25 L');
    assert.equal(formatWaterShort(1200, 'kg'), '1.2 L');
    assert.equal(formatWaterShort(2000, 'kg'), '2 L');
    assert.equal(formatWaterShort(fromDisplayWater(40, 'lb'), 'lb'), '40 fl oz');
  });

  it('moves a water goal to the nearest one on offer in the new unit', () => {
    // 2,500 ml is 85 fl oz, which isn't offered: 80 is.
    assert.equal(toDisplayWater(nearestWaterGoal(2500, 'lb'), 'lb'), 80);
    // And 80 fl oz, 2,366 ml, goes back to 2,500.
    assert.equal(nearestWaterGoal(fromDisplayWater(80, 'lb'), 'kg'), 2500);
    assert.equal(toDisplayWater(nearestWaterGoal(4000, 'lb'), 'lb'), 128);
    assert.equal(nearestWaterGoal(fromDisplayWater(48, 'lb'), 'kg'), 1500);
    assert.equal(nearestWaterGoal(fromDisplayWater(64, 'lb'), 'kg'), 2000);
    // One already on offer stays, as do ones beyond either end.
    assert.equal(nearestWaterGoal(3000, 'kg'), 3000);
    assert.equal(nearestWaterGoal(500, 'kg'), 1500);
    assert.equal(nearestWaterGoal(9000, 'kg'), 4000);
    // Every goal on offer survives there and back.
    for (const ml of [1500, 2000, 2500, 3000, 3500, 4000]) {
      assert.equal(nearestWaterGoal(nearestWaterGoal(ml, 'lb'), 'kg'), ml);
    }
  });
});
