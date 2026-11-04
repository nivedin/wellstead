/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SetTag } from '@/db/types';

import { e1rm, points, rangeBounds, recordSetId, sessionValue, summarize, topSets } from './progress';

const set = (weight_kg: number | null, reps: number | null, tag: SetTag = 'normal', seconds: number | null = null) => ({
  tag,
  weight_kg,
  reps,
  seconds,
});

describe('progress', () => {
  it('estimates a one-rep max, and a single is the weight itself', () => {
    assert.equal(e1rm(100, 1), 100);
    assert.equal(e1rm(100, 5), 100 * (1 + 5 / 30));
    assert.equal(e1rm(0, 5), 0);
  });

  it('measures a workout from its working sets only', () => {
    const sets = [set(140, 1, 'warmup'), set(100, 5), set(90, 8)];
    assert.equal(sessionValue(sets, 'heaviest'), 100);
    assert.equal(sessionValue(sets, 'volume'), 100 * 5 + 90 * 8);
    assert.equal(sessionValue(sets, 'e1rm'), e1rm(100, 5));
    assert.equal(sessionValue([set(null, 12), set(null, 10)], 'most_reps'), 12);
    assert.equal(sessionValue([set(null, 12), set(null, 10)], 'total_reps'), 22);
    assert.equal(sessionValue([set(null, null, 'normal', 60), set(null, null, 'normal', 45)], 'longest'), 60);
    assert.equal(sessionValue([set(null, 8)], 'heaviest'), null);
  });

  it('windows whole days ending today, stepping back by whole periods', () => {
    const now = new Date(2025, 5, 22, 15, 30).getTime();
    const { start, end } = rangeBounds('month', 0, now);
    assert.equal(end, new Date(2025, 5, 23).getTime());
    assert.equal(start, new Date(2025, 4, 26).getTime());
    assert.equal(rangeBounds('month', 1, now).end, start);
  });

  it('keeps one point per workout in the window, oldest first, and compares with the window before', () => {
    const day = (d: number) => new Date(2025, 5, d, 12).getTime();
    const sessions = [
      { workout_id: 'c', workout_name: 'C', at: day(20), sets: [set(100, 5)] },
      { workout_id: 'b', workout_name: 'B', at: day(10), sets: [set(90, 5)] },
      { workout_id: 'a', workout_name: 'A', at: day(1), sets: [set(80, 5)] },
    ];
    const current = points(sessions, 'heaviest', { start: day(5), end: day(25) });
    assert.deepEqual(
      current.map((p) => p.workout_id),
      ['b', 'c'],
    );
    const previous = points(sessions, 'heaviest', { start: day(0), end: day(5) });
    const { best, change } = summarize(current, previous);
    assert.equal(best, 100);
    assert.equal(change, 0.25);
  });

  it('ranks each workout by its best working set, the earlier one first on a tie', () => {
    const sessions = [
      { workout_id: 'new', workout_name: 'N', at: 3, sets: [set(100, 5), set(120, 5, 'warmup')] },
      { workout_id: 'mid', workout_name: 'M', at: 2, sets: [set(105, 3), set(90, 5)] },
      { workout_id: 'old', workout_name: 'O', at: 1, sets: [set(100, 5), set(100, 5)] },
      { workout_id: 'first', workout_name: 'F', at: 0, sets: [set(60, 5)] },
    ];
    const top = topSets(sessions, 'weight_reps');
    // One set per workout; 100 × 5 beats 105 × 3 on estimated max, and the older 100 × 5 comes first.
    assert.deepEqual(
      top.map((r) => [r.workout_id, r.set.weight_kg]),
      [
        ['old', 100],
        ['new', 100],
        ['mid', 105],
      ],
    );
  });

  it('marks only the best completed set that beats every earlier workout', () => {
    const sets = [
      { id: '1', completed_at: 1, ...set(100, 5) },
      { id: '2', completed_at: 1, ...set(102.5, 5) },
      { id: '3', completed_at: null, ...set(120, 5) },
    ];
    assert.equal(recordSetId(sets, e1rm(100, 5), 'weight_reps'), '2');
    assert.equal(recordSetId(sets, e1rm(110, 5), 'weight_reps'), null);
    assert.equal(recordSetId(sets, null, 'weight_reps'), null);
  });
});
