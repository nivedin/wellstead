/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SetTag } from '@/db/types';

import {
  allTime,
  bodyWeightRatio,
  exerciseBests,
  recordSessions,
  repRecords,
  setsLine,
  type StatSession,
} from './exercise-stats';
import { e1rm } from './progress';

const DAY = 86_400_000;
const now = new Date(2026, 11, 21, 12).getTime();
const daysAgo = (n: number) => now - n * DAY;

const set = (weight_kg: number | null, reps: number | null, tag: SetTag = 'normal', seconds: number | null = null) => ({
  tag,
  weight_kg,
  reps,
  seconds,
});
const session = (id: string, at: number, sets: ReturnType<typeof set>[]): StatSession => ({
  workout_id: id,
  workout_name: 'Push',
  at,
  sets,
});

describe('exercise stats', () => {
  const bench = [
    session('a', daysAgo(30), [set(100, 1, 'warmup'), set(70, 10), set(70, 9)]),
    session('b', daysAgo(20), [set(75, 5), set(75, 5)]),
    session('c', daysAgo(3), [set(85, 3), set(60, 12)]),
  ];

  it('finds each best of all time, ignoring warm-ups, and marks a recent one that beat the past as New', () => {
    const bests = exerciseBests(bench, 'weight_reps', now);
    assert.deepEqual(
      bests.map((b) => [b.key, b.value, b.workout_id, b.isNew]),
      [
        ['e1rm', e1rm(85, 3), 'c', true],
        ['heaviest', 85, 'c', true],
        ['biggest_set', 720, 'c', true],
        ['volume', 1330, 'a', false],
      ],
    );
    assert.equal(bests[1].set?.reps, 3);
  });

  it('never calls a first session New, and keeps the earlier of equals', () => {
    assert.equal(exerciseBests([session('a', daysAgo(1), [set(50, 5)])], 'weight_reps', now)[0].isNew, false);
    const tied = exerciseBests([session('a', daysAgo(9), [set(50, 5)]), session('b', daysAgo(1), [set(50, 5)])], 'weight_reps', now);
    assert.equal(tied[0].workout_id, 'a');
  });

  it('measures bodyweight and timed exercises by their own bests', () => {
    const bw = exerciseBests([session('a', daysAgo(9), [set(null, 12), set(10, 8)])], 'bodyweight_reps', now);
    assert.deepEqual(bw.map((b) => [b.key, b.value]), [['most_reps', 12], ['total_reps', 20], ['added', 10]]);
    const timed = exerciseBests([session('a', daysAgo(9), [set(null, null, 'normal', 60), set(null, null, 'normal', 45)])], 'duration', now);
    assert.deepEqual(timed.map((b) => [b.key, b.value]), [['longest', 60], ['total_time', 105]]);
  });

  it('keeps the heaviest weight for at least each rep count', () => {
    const records = repRecords(bench, now);
    assert.deepEqual(
      records.map((r) => [r.reps, r.weight_kg, r.workout_id, r.isNew]),
      [
        [1, 85, 'c', true],
        [3, 85, 'c', true],
        [5, 75, 'b', false],
        [8, 70, 'a', false],
        [10, 70, 'a', false],
        [12, 60, 'c', false],
      ],
    );
  });

  it('sets the best estimate against the latest weigh-in, and the first month against the nearest one', () => {
    const july = new Date(2026, 6, 14).getTime();
    const sessions = [session('a', july, [set(60, 5)]), ...bench];
    const ratio = bodyWeightRatio(
      sessions,
      [
        { kg: 75, logged_at: new Date(2026, 6, 10).getTime() },
        { kg: 80, logged_at: daysAgo(2) },
      ],
      now,
    );
    assert.ok(ratio);
    assert.equal(ratio.ratio, e1rm(85, 3) / 80);
    assert.equal(ratio.first?.ratio, e1rm(60, 5) / 75);
    assert.equal(bodyWeightRatio(sessions, [], now), null);
    // Started this month: nothing to compare with yet.
    assert.equal(bodyWeightRatio(bench.slice(2), [{ kg: 80, logged_at: now }], now)?.first, null);
  });

  it('marks the workouts that set a record, never the first', () => {
    assert.deepEqual([...recordSessions(bench, 'weight_reps')], ['c']);
    assert.deepEqual([...recordSessions([...bench, session('d', daysAgo(1), [set(90, 3)])], 'weight_reps')], ['c', 'd']);
  });

  it('totals every working set, and counts sessions a week', () => {
    const totals = allTime(bench, now);
    assert.deepEqual(totals && { ...totals, perWeek: Math.round(totals.perWeek * 10) / 10 }, {
      sessions: 3,
      sets: 6,
      reps: 44,
      volume: 1330 + 750 + 975,
      seconds: 0,
      first: daysAgo(30),
      perWeek: 0.7,
    });
    assert.equal(allTime([], now), null);
  });

  it('writes a session in a line, each weight once for its run of sets', () => {
    assert.equal(setsLine([set(77.5, 8), set(77.5, 8), set(77.5, 7)], 'weight_reps', 'kg'), '77.5 kg × 8, 8, 7');
    assert.equal(
      setsLine([set(40, 5, 'warmup'), set(82.5, 6), set(82.5, 5), set(80, 6)], 'weight_reps', 'kg'),
      '82.5 kg × 6, 5 · 80 kg × 6',
    );
    assert.equal(setsLine([set(null, 12), set(0, 10), set(10, 8)], 'bodyweight_reps', 'kg'), '12, 10 reps · +10 kg × 8');
    assert.equal(setsLine([set(null, 1)], 'bodyweight_reps', 'kg'), '1 rep');
    assert.equal(setsLine([set(null, 1), set(null, 1)], 'bodyweight_reps', 'kg'), '1, 1 reps');
    assert.equal(setsLine([set(-20, 8)], 'bodyweight_reps', 'kg'), '−20 kg × 8');
    assert.equal(setsLine([set(null, null, 'normal', 90)], 'duration', 'kg'), '1:30');
    assert.equal(setsLine([set(40, 8, 'warmup'), set(40, 6, 'warmup')], 'weight_reps', 'kg'), '40 kg × 8, 6');
  });
});
