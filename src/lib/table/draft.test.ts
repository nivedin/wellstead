import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SetTag, SetValues } from '@/db/types';
import type { WorkoutDetail } from '@/db/workouts';

import { withChange } from './draft';
import { setInHand } from './hand';

const set = (id: string, weight_kg: number | null, reps: number | null, tag: SetTag = 'normal', completed_at: number | null = null) =>
  ({ id, tag, weight_kg, reps, seconds: null, completed_at }) satisfies SetValues & Record<string, unknown>;
const shown = (sets: SetValues[]) => sets.map((s) => [s.weight_kg, s.reps]);

test('a change shows on the sets it will be carried down to', () => {
  // The same plan as `carryDown`'s own test.
  const sets = [set('a', 35, 10), set('b', 20, 10, 'warmup'), set('c', 35, 10), set('d', 35, null), set('e', 37.5, 10), set('f', 35, 10)];
  const changed = withChange(sets, 'a', { weight_kg: 40, reps: 8 });
  assert.deepEqual(shown(changed), [[40, 8], [20, 10], [40, 8], [40, null], [37.5, 10], [35, 10]]);
  assert.equal(changed[1], sets[1]);
});

test('it stops at a set that is done, and only touches those below', () => {
  const sets = [set('a', 40, 8), set('b', 40, 8), set('c', 40, 8, 'normal', 1), set('d', 40, 8)];
  assert.deepEqual(shown(withChange(sets, 'b', { weight_kg: 45 })), [[40, 8], [45, 8], [40, 8], [40, 8]]);
  assert.deepEqual(shown(withChange(sets, 'a', { weight_kg: 45 })), [[45, 8], [45, 8], [40, 8], [40, 8]]);
});

test('a number half typed stays in its own row', () => {
  const sets = [set('a', 40, 8), set('b', 40, 8), set('c', 40, 8)];
  assert.deepEqual(shown(withChange(sets, 'a', { weight_kg: 4 }, 'weight_kg')), [[4, 8], [40, 8], [40, 8]]);
  // What was typed before it is done with.
  assert.deepEqual(shown(withChange(sets, 'a', { weight_kg: 45, reps: 1 }, 'reps')), [[45, 1], [45, 8], [45, 8]]);
});

test('nothing changed is nothing to carry', () => {
  const sets = [set('a', 40, 8), set('b', 40, 8)];
  assert.deepEqual(withChange(sets, 'a', { weight_kg: 40 }), sets);
  assert.equal(withChange(sets, 'gone', { weight_kg: 45 }), sets);
});

test('the set being timed is the one to do now', () => {
  const workout = { exercises: [{ id: 'x', superset_id: null, sets: [set('a', null, null), set('b', null, null)] }] } as unknown as WorkoutDetail;
  assert.equal(setInHand(workout, null, null)!.set.id, 'a');
  assert.equal(setInHand(workout, null, 'b')!.set.id, 'b');
  assert.equal(setInHand(workout, null, 'gone')!.set.id, 'a');
});
