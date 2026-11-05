/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatDuration,
  formatHoursMinutes,
  formatWeight,
  fromDisplayWeight,
  toDisplayWeight,
  fromDisplayWater,
  glassMl,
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
});
