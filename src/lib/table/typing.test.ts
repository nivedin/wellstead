import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Exercise } from '@/db/types';

import type { FieldKind } from '../keypad';
import { firstBlank, isAhead, nextCell, type Cell } from './typing';

type Lift = Pick<Exercise, 'kind' | 'equipment'>;
const curl: Lift = { kind: 'weight_reps', equipment: 'dumbbell' };
const pushUp: Lift = { kind: 'bodyweight_reps', equipment: 'bodyweight' };
const plank: Lift = { kind: 'duration', equipment: 'bodyweight' };
const set = (id: string, done = false, weight_kg: number | null = null, reps: number | null = null) =>
  ({ id, weight_kg, reps, seconds: null, completed_at: done ? 1 : null });

/** Every number the keys come to from one, by Next alone. */
function walk(exercise: Lift, sets: ReturnType<typeof set>[], from: Cell, live = true): string[] {
  const seen: string[] = [];
  for (let at: Cell | null = from; at; at = nextCell(exercise, sets, at, live)) seen.push(`${at.setId}:${at.field}`);
  return seen;
}
const at = (setId: string, field: FieldKind): Cell => ({ setId, field });

test('the keys go left to right, then down', () => {
  const sets = [set('a'), set('b'), set('c')];
  assert.deepEqual(walk(curl, sets, at('a', 'weight')), ['a:weight', 'a:reps', 'b:weight', 'b:reps', 'c:weight', 'c:reps']);
  assert.deepEqual(walk(pushUp, sets, at('a', 'reps')), ['a:reps', 'b:reps', 'c:reps']);
  assert.deepEqual(walk(plank, sets, at('b', 'time')), ['b:time', 'c:time']);
});

test('they pass over what is done, but for in a finished workout', () => {
  const sets = [set('a'), set('b', true), set('c')];
  assert.deepEqual(walk(curl, sets, at('a', 'reps')), ['a:reps', 'c:weight', 'c:reps']);
  const over = [set('a', true), set('b', true)];
  assert.deepEqual(walk(curl, over, at('a', 'weight'), false), ['a:weight', 'a:reps', 'b:weight', 'b:reps']);
});

test('a weight on the body is typed before its reps, and one taken away leads to them', () => {
  const sets = [set('a', false, 10, 8), set('b', false, null, 8)];
  assert.deepEqual(walk(pushUp, sets, at('a', 'weight')), ['a:weight', 'a:reps', 'b:weight', 'b:reps']);
  assert.deepEqual(nextCell(pushUp, [set('a', false, null, 8)], at('a', 'weight'), true), at('a', 'reps'));
});

test('with nothing to log the keys start at the first number there is none of', () => {
  const sets = [set('a')];
  assert.equal(firstBlank(curl, sets, set('a')), 'weight');
  assert.equal(firstBlank(curl, sets, set('a', false, 20)), 'reps');
  assert.equal(firstBlank(curl, sets, set('a', false, 20, 8)), null);
  assert.equal(firstBlank(pushUp, sets, set('a')), 'reps');
  assert.equal(firstBlank(plank, sets, set('a')), 'time');
});

test('a set is only filled in while one before it is still to do', () => {
  const sets = [set('a', true), set('b'), set('c')];
  assert.equal(isAhead(sets, 'b'), false);
  assert.equal(isAhead(sets, 'c'), true);
  assert.equal(isAhead([set('a', true), set('b', true), set('c')], 'c'), false);
});
