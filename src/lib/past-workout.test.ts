/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SetTag } from '@/db/types';

import type { HeartSample } from './heart';
import { beadsOf, momentOf, momentsOf, readSet, stepped } from './past-workout';

const start = Date.UTC(2026, 11, 25, 17);
const at = (minutes: number) => start + minutes * 60_000;

const set = (id: string, minutes: number | null, tag: SetTag = 'normal') => ({
  id,
  tag,
  weight_kg: 80,
  reps: 8,
  seconds: null,
  completed_at: minutes === null ? null : at(minutes),
  deleted_at: null as number | null,
});
const workout = (exercises: { superset?: string; sets: ReturnType<typeof set>[] }[], end = 60) => ({
  started_at: start,
  ended_at: at(end),
  exercises: exercises.map(({ superset, sets }, i) => ({ id: `e${i}`, superset_id: superset ?? null, sets })),
});

describe('beadsOf', () => {
  it('has the done sets in the order they were done, with warm-ups and records said', () => {
    const beads = beadsOf(
      workout([{ sets: [set('a', 4, 'warmup'), set('b', 8), set('c', null)] }, { sets: [set('d', 20), set('e', 6)] }]),
      new Set(['d']),
    );
    assert.deepEqual(
      beads.map(({ exercise, set, at: when, warmup, record }) => [
        exercise,
        set,
        (when - start) / 60_000,
        warmup,
        record,
      ]),
      [
        [0, 0, 4, true, false],
        [1, 1, 6, false, false],
        [0, 1, 8, false, false],
        [1, 0, 20, false, true],
      ],
    );
  });

  it("gives a superset's exercises a line each, three at most", () => {
    const beads = beadsOf(
      workout([
        { sets: [set('a', 2)] },
        { superset: 's', sets: [set('b', 4)] },
        { superset: 's', sets: [set('c', 5)] },
        { superset: 's', sets: [set('d', 6)] },
        { superset: 's', sets: [set('e', 7)] },
        { superset: 't', sets: [set('f', 9)] },
      ]),
      new Set(),
    );
    assert.deepEqual(
      beads.map((b) => b.line),
      [0, 0, 1, 2, 2, 0],
    );
  });

  it('has none for a workout whose sets all have one time, and leaves out one added after the end', () => {
    assert.deepEqual(beadsOf(workout([{ sets: [set('a', 60), set('b', 60)] }]), new Set()), []);
    assert.deepEqual(beadsOf(workout([{ sets: [set('a', 5), set('b', 9), set('c', 60)] }]), new Set()).length, 2);
  });
});

describe('momentsOf', () => {
  const beads = beadsOf(workout([{ sets: [set('a', 10), set('b', 20)] }]), new Set());
  const heart: HeartSample[] = [
    [at(9), 120],
    [at(10), 150],
    [at(11), 140],
  ];

  it('is at the nearest set, and has the heart only close to a reading', () => {
    const moments = momentsOf(start, at(60), 61, beads, heart);
    assert.deepEqual([moments[0].at, moments[60].at], [start, at(60)]);
    assert.deepEqual(
      [moments[0], moments[10], moments[14], moments[16], moments[60]].map((m) => m.bead),
      [0, 0, 0, 1, 1],
    );
    assert.deepEqual(
      [moments[7], moments[8], moments[10], moments[12], moments[13]].map((m) => m.bpm),
      [null, 120, 150, 140, null],
    );
  });

  it('stands without sets, without a heart, and for a workout of no length', () => {
    assert.deepEqual(momentsOf(start, at(1), 2, [], []), [
      { at: start, bead: null, bpm: null },
      { at: at(1), bead: null, bpm: null },
    ]);
    assert.equal(momentsOf(start, start, 1, beads, heart)[0].at, start);
  });

  it('is found again from a set', () => {
    assert.equal(momentOf(beads[1], start, at(60), 61), 20);
    assert.equal(momentOf(beads[1], start, start, 61), 60);
  });
});

describe('stepped', () => {
  // Checked right after each other, the first two are at one moment.
  const beads = beadsOf(workout([{ sets: [set('a', 10), set('b', 10.02), set('c', 30)] }]), new Set());
  const step = (bead: number | null, by: number) =>
    stepped(bead === null ? null : { moment: 0, bead }, by, beads, at(0), at(60), 61);

  it('goes through every set, however close together they were done', () => {
    assert.equal(momentOf(beads[0], at(0), at(60), 61), momentOf(beads[1], at(0), at(60), 61));
    assert.deepEqual(
      [step(null, 1), step(0, 1), step(1, 1)],
      [
        { moment: 10, bead: 0 },
        { moment: 10, bead: 1 },
        { moment: 30, bead: 2 },
      ],
    );
    assert.deepEqual([step(null, -1)?.bead, step(2, -1)?.bead, step(1, -1)?.bead], [2, 1, 0]);
  });

  it('comes to none past the ends', () => {
    assert.equal(step(2, 1), null);
    assert.equal(step(0, -1), null);
    assert.equal(stepped(null, 1, [], at(0), at(60), 61), null);
  });
});

describe('readSet', () => {
  it('says what a set was, the number first', () => {
    assert.deepEqual(readSet({ weight_kg: 82.5, reps: 8, seconds: null }, 'weight_reps', 'kg'), {
      figure: '82.5',
      unit: 'kg × 8',
    });
    assert.deepEqual(readSet({ weight_kg: null, reps: 12, seconds: null }, 'bodyweight_reps', 'kg'), {
      figure: '12',
      unit: 'reps',
    });
    assert.deepEqual(readSet({ weight_kg: -20, reps: 8, seconds: null }, 'bodyweight_reps', 'kg'), {
      figure: '−20',
      unit: 'kg × 8',
    });
    assert.deepEqual(readSet({ weight_kg: null, reps: null, seconds: 90 }, 'duration', 'kg'), {
      figure: '1:30',
      unit: '',
    });
  });
});
