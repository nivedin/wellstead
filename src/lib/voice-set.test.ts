/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { WorkoutDetail } from '@/db/workouts';

import { type Focus, nextEntry, spokenValues, voiceSet } from './voice-set';

const set = (id: string, completed_at: number | null = null) => ({ id, completed_at }) as WorkoutDetail['exercises'][number]['sets'][number];
const exercise = (id: string, sets: ReturnType<typeof set>[], superset_id: string | null = null) => ({ id, sets, superset_id });
const workout = (...exercises: ReturnType<typeof exercise>[]) => ({ exercises }) as unknown as WorkoutDetail;
const target = (w: WorkoutDetail, focus: Focus | null = null) => {
  const found = voiceSet(w, focus);
  return found && `${found.entry.id}:${found.set?.id ?? 'new'}`;
};

describe('voiceSet', () => {
  it('starts with the first exercise that has a set to do', () => {
    assert.equal(target(workout(exercise('bench', [set('a'), set('b')]), exercise('row', [set('c')]))), 'bench:a');
    assert.equal(target(workout(exercise('bench', [set('a', 1)]), exercise('row', [set('c')]))), 'bench:new');
  });

  it('stays on the exercise checked last, and adds a set once its own are done', () => {
    const w = workout(exercise('bench', [set('a', 1), set('b', 2)]), exercise('row', [set('c')]));
    assert.equal(target(w), 'bench:new');
    // Checked out of order: the exercise of the latest check.
    assert.equal(target(workout(exercise('bench', [set('a'), set('b', 5)]), exercise('row', [set('c', 3), set('d')]))), 'bench:a');
  });

  it('moves on after "Next exercise", until a set is checked after it', () => {
    const w = workout(exercise('bench', [set('a', 1), set('b', 2)]), exercise('row', [set('c')]));
    assert.equal(target(w, { entryId: 'row', at: 3 }), 'row:c');
    assert.equal(target(w, { entryId: 'row', at: 1 }), 'bench:new');
  });

  it('goes round a superset', () => {
    const a = (sets: ReturnType<typeof set>[]) => exercise('curl', sets, 's');
    const b = (sets: ReturnType<typeof set>[]) => exercise('pushdown', sets, 's');
    assert.equal(target(workout(a([set('a1', 1), set('a2')]), b([set('b1'), set('b2')]))), 'pushdown:b1');
    assert.equal(target(workout(a([set('a1', 1), set('a2')]), b([set('b1', 2), set('b2')]))), 'curl:a2');
    assert.equal(target(workout(a([set('a1', 1)]), b([set('b1', 2)]))), 'curl:new');
  });

  it('starts a superset over from the exercise moved to, the one just done too', () => {
    const w = (b1: number | null) =>
      workout(exercise('curl', [set('a1', 1), set('a2')], 's'), exercise('pushdown', [set('b1', b1), set('b2')], 's'));
    assert.equal(target(w(null), { entryId: 'curl', at: 2 }), 'curl:a2');
    assert.equal(target(w(2), { entryId: 'pushdown', at: 3 }), 'pushdown:b2');
    // A set checked since then, and it goes round again.
    assert.equal(target(w(5), { entryId: 'pushdown', at: 3 }), 'curl:a2');
  });
});

describe('nextEntry', () => {
  it('skips the rest of a superset', () => {
    const w = workout(exercise('curl', [], 's'), exercise('pushdown', [], 's'), exercise('raise', []));
    assert.equal(nextEntry(w, w.exercises[0])?.id, 'raise');
    assert.equal(nextEntry(w, w.exercises[2]), null);
  });
});

describe('spokenValues', () => {
  const spoken = (weight: number | null, unit: 'kg' | 'lb' | null, reps: number | null, seconds: number | null = null) => ({
    weight,
    unit,
    reps,
    seconds,
  });
  const barbell = { kind: 'weight_reps', equipment: 'barbell' } as const;

  it('takes the weight in the unit said, or the exercise’s own', () => {
    assert.deepEqual(spokenValues(spoken(80, null, 8), barbell, 'kg'), { weight_kg: 80, reps: 8 });
    assert.deepEqual(spokenValues(spoken(100, 'lb', 5), barbell, 'kg'), { weight_kg: 45.359237, reps: 5 });
    assert.deepEqual(spokenValues(spoken(100, null, 5), barbell, 'lb'), { weight_kg: 45.359237, reps: 5 });
    assert.deepEqual(spokenValues(spoken(null, null, 12), barbell, 'kg'), { reps: 12 });
  });

  it('stores an assisted exercise’s help below zero', () => {
    assert.deepEqual(spokenValues(spoken(20, 'kg', 8), { kind: 'bodyweight_reps', equipment: 'machine' }, 'kg'), {
      weight_kg: -20,
      reps: 8,
    });
  });

  it('takes a number alone as reps where there’s only the body to lift', () => {
    const pushUp = { kind: 'bodyweight_reps', equipment: 'bodyweight' } as const;
    assert.deepEqual(spokenValues(spoken(40, null, null), pushUp, 'kg'), { reps: 40 });
    assert.deepEqual(spokenValues(spoken(20, 'kg', null), pushUp, 'kg'), { weight_kg: 20 });
    assert.deepEqual(spokenValues(spoken(20, null, 8), pushUp, 'kg'), { weight_kg: 20, reps: 8 });
    assert.deepEqual(spokenValues(spoken(40, null, null), { kind: 'bodyweight_reps', equipment: 'machine' }, 'kg'), { weight_kg: -40 });
    assert.equal(spokenValues(spoken(null, null, null, 45), pushUp, 'kg'), null);
  });

  it('takes only a time for a timed exercise', () => {
    const plank = { kind: 'duration', equipment: 'bodyweight' } as const;
    assert.deepEqual(spokenValues(spoken(null, null, null, 45), plank, 'kg'), { seconds: 45 });
    assert.equal(spokenValues(spoken(80, 'kg', 8), plank, 'kg'), null);
    assert.equal(spokenValues(spoken(null, null, null, 45), barbell, 'kg'), null);
  });
});
