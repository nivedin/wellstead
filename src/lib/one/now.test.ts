/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { WorkoutDetail } from '@/db/workouts';

import type { Focus } from '../voice-set';

import { groupOf, setAfter, setNow } from './now';

const set = (id: string, completed_at: number | null = null) => ({ id, completed_at });
const exercise = (id: string, sets: ReturnType<typeof set>[], superset_id: string | null = null) => ({ id, sets, superset_id });
const workout = (...exercises: ReturnType<typeof exercise>[]) => ({ exercises }) as unknown as WorkoutDetail;
const now = (w: WorkoutDetail, focus: Focus | null = null) => setNow(w, focus)?.set.id ?? null;
const after = (w: WorkoutDetail, focus: Focus | null = null) => {
  const current = setNow(w, focus);
  return current && (setAfter(w, current)?.set.id ?? null);
};

describe('setNow', () => {
  it('goes through the exercises in order, and ends with null', () => {
    assert.equal(now(workout(exercise('bench', [set('a'), set('b')]), exercise('row', [set('c')]))), 'a');
    assert.equal(now(workout(exercise('bench', [set('a', 1), set('b')]), exercise('row', [set('c')]))), 'b');
    assert.equal(now(workout(exercise('bench', [set('a', 1), set('b', 2)]), exercise('row', [set('c')]))), 'c');
    assert.equal(now(workout(exercise('bench', [set('a', 1), set('b', 2)]), exercise('row', [set('c', 3)]))), null);
    assert.equal(now(workout()), null);
  });

  it('comes back for an exercise passed over, after the ones that follow', () => {
    const w = (row: number | null, raise: number | null) =>
      workout(exercise('bench', [set('a')]), exercise('row', [set('b', row)]), exercise('raise', [set('c', raise)]));
    assert.equal(now(w(null, null), { entryId: 'row', at: 1 }), 'b');
    assert.equal(now(w(2, null), { entryId: 'row', at: 1 }), 'c');
    assert.equal(now(w(2, 3)), 'a');
  });

  it('skips exercises without a set', () => {
    assert.equal(now(workout(exercise('bench', [set('a', 1)]), exercise('press', []), exercise('row', [set('c')]))), 'c');
  });

  it('goes round a superset, then on past it', () => {
    const w = (...at: (number | null)[]) =>
      workout(
        exercise('curl', [set('c1', at[0]), set('c2', at[1])], 's'),
        exercise('push', [set('p1', at[2]), set('p2', at[3])], 's'),
        exercise('raise', [set('r1')]),
      );
    assert.equal(now(w(1, null, null, null)), 'p1');
    assert.equal(now(w(1, null, 2, null)), 'c2');
    assert.equal(now(w(1, 3, 2, 4)), 'r1');
  });
});

describe('setAfter', () => {
  it('is what comes up once the set is checked', () => {
    const w = workout(exercise('bench', [set('a', 1), set('b')]), exercise('row', [set('c')]));
    assert.equal(after(w), 'c');
    assert.equal(after(workout(exercise('bench', [set('a', 1), set('b')]))), null);
  });

  it('is the partner in a superset', () => {
    assert.equal(after(workout(exercise('curl', [set('a'), set('b')], 's'), exercise('push', [set('c')], 's'))), 'c');
  });
});

describe('groupOf', () => {
  it('is the whole superset, or the exercise alone', () => {
    const w = workout(exercise('curl', [], 's'), exercise('push', [], 's'), exercise('raise', []));
    assert.deepEqual(groupOf(w, w.exercises[1]).map((e) => e.id), ['curl', 'push']);
    assert.deepEqual(groupOf(w, w.exercises[2]).map((e) => e.id), ['raise']);
  });
});
