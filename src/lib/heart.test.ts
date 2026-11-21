/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  cleanHeart,
  clipHeart,
  hasHeartLine,
  heartAxis,
  heartRuns,
  heartScale,
  heartSummary,
  heartWindow,
  minuteTicks,
  type HeartSample,
} from './heart';
import { HEART_MOST } from './watch-sync';

describe('cleanHeart', () => {
  it('keeps whole beats from 1 to 300, oldest first, one per time', () => {
    assert.deepEqual(
      cleanHeart([
        [3000, 120.6],
        [1000, 0],
        [2000, 301],
        [4000, -5],
        [5000, Number.POSITIVE_INFINITY],
        [Number.NaN, 100],
        [1500, 1],
        [3000, 99],
        [6000, 300],
        'x',
        [7000],
        ['8000', 100],
      ]),
      [
        [1500, 1],
        [3000, 121],
        [6000, 300],
      ],
    );
  });

  it('reads anything that isn’t a list as nothing, and cuts a list too long', () => {
    assert.deepEqual(cleanHeart({}), []);
    const many = Array.from({ length: HEART_MOST + 10 }, (_, i) => [i, 100]);
    const kept = cleanHeart(many);
    assert.equal(kept.length, HEART_MOST);
    assert.deepEqual(kept.at(-1), [HEART_MOST - 1, 100]);
  });
});

describe('the readings a chart draws', () => {
  const samples: HeartSample[] = [
    [0, 100],
    [5000, 110],
    [10_000, 150],
    [100_000, 120],
    [200_000, 130],
    [205_000, 125],
  ];

  it('clips to a workout’s times, both ends included', () => {
    assert.deepEqual(clipHeart(samples, 5000, 100_000), samples.slice(1, 4));
  });

  it('keeps the two minutes up to the newest for the live line', () => {
    assert.deepEqual(heartWindow(samples), samples.slice(3));
    assert.deepEqual(heartWindow([]), []);
  });

  it('averages every reading and finds the highest, and when', () => {
    assert.deepEqual(heartSummary(samples), { average: 123, max: 150, maxAt: 10_000 });
    assert.equal(heartSummary([]), null);
  });

  it('breaks the line where readings are further apart than the gap, leaving a lone one on its own', () => {
    assert.deepEqual(heartRuns(samples, 60_000), [samples.slice(0, 3), [samples[3]], samples.slice(4)]);
    assert.deepEqual(heartRuns([], 60_000), []);
  });

  it('has a line only with two readings in a row close enough to join', () => {
    assert.equal(hasHeartLine(samples, 60_000), true);
    assert.equal(hasHeartLine([[0, 100], [300_000, 110], [600_000, 120]], 60_000), false);
    assert.equal(hasHeartLine([[0, 100]], 60_000), false);
  });

  it('scales to the readings, at least 10 BPM tall about their middle', () => {
    assert.deepEqual(heartScale(samples), { lo: 100, hi: 150 });
    assert.deepEqual(heartScale([[0, 120], [5000, 124]]), { lo: 117, hi: 127 });
  });

  it('pads a finished workout’s axis to round tens, with at most three round grid lines', () => {
    assert.deepEqual(heartAxis([[0, 82], [1, 163]]), { lo: 70, hi: 180, grid: [80, 120, 160] });
    const flat = heartAxis([[0, 120], [1, 124]]);
    assert.ok(flat.grid.length >= 2 && flat.grid.length <= 3);
    assert.ok(flat.grid.every((v) => v >= flat.lo && v <= flat.hi && v % 10 === 0));
  });

  it('marks the minutes from the start, at most six', () => {
    assert.deepEqual(minuteTicks(50 * 60_000), [0, 10, 20, 30, 40, 50]);
    assert.deepEqual(minuteTicks(20 * 60_000), [0, 5, 10, 15, 20]);
    assert.deepEqual(minuteTicks(8 * 60_000), [0, 2, 4, 6, 8]);
    assert.deepEqual(minuteTicks(95 * 60_000), [0, 30, 60, 90]);
  });
});
