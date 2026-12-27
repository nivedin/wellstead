import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { TemplateDraft } from '@/db/templates';
import type { Exercise } from '@/db/types';

import {
  cellAfter,
  withAdded,
  withExercise,
  withJoined,
  withMoved,
  withOneMore,
  withoutExercise,
  withoutSet,
  withParted,
  withReplaced,
  withSet,
  type DraftSet,
} from './template-draft';

const set = (id: string, weight_kg: number | null = 80, reps: number | null = 8): DraftSet => ({
  id,
  tag: 'normal',
  weight_kg,
  reps,
  seconds: null,
});
const entry = (id: string, sets = [set(`${id}1`), set(`${id}2`)], superset_id: string | null = null) => ({
  id,
  exercise_id: `x${id}`,
  superset_id,
  rest_seconds: 90,
  notes: 'slow',
  sets,
});
const draft = (...exercises: TemplateDraft['exercises']): TemplateDraft => ({
  id: 't',
  folder_id: null,
  name: 'Push',
  notes: '',
  exercises,
});
const order = (d: TemplateDraft) => d.exercises.map((e) => e.id).join('');
const groups = (d: TemplateDraft) => d.exercises.map((e) => e.superset_id);

test('a change to a set leaves the other exercises the same ones', () => {
  const before = draft(entry('a'), entry('b'));
  const after = withSet(before, 'b2', { reps: 5 });
  assert.equal(after.exercises[1].sets[1].reps, 5);
  assert.equal(after.exercises[1].sets[0], before.exercises[1].sets[0]);
  assert.equal(after.exercises[0], before.exercises[0]);
  assert.equal(before.exercises[1].sets[1].reps, 8);
  assert.deepEqual(withSet(before, 'gone', { reps: 5 }).exercises, before.exercises);
});

test('added exercises come last, each with a set to fill in', () => {
  const after = withAdded(draft(entry('a')), ['curl', 'dip']);
  assert.deepEqual(
    after.exercises.map((e) => e.exercise_id),
    ['xa', 'curl', 'dip'],
  );
  assert.deepEqual(
    after.exercises.map((e) => e.sets.length),
    [2, 1, 1],
  );
  assert.equal(new Set(after.exercises.flatMap((e) => [e.id, ...e.sets.map((s) => s.id)])).size, 7);
});

test('an exercise is moved to any place, and one that has gone moves nothing', () => {
  const d = draft(entry('a'), entry('b'), entry('c'));
  assert.equal(order(withMoved(d, 'a', 2)), 'bca');
  assert.equal(order(withMoved(d, 'c', 0)), 'cab');
  assert.equal(order(withMoved(d, 'b', 1)), 'abc');
  assert.equal(withMoved(d, 'z', 0), d);
});

test('another exercise keeps the sets and their kinds, without the numbers and the rest of the one before', () => {
  const warm: DraftSet = { ...set('a1'), tag: 'warmup' };
  const after = withReplaced(draft(entry('a', [warm, set('a2')], 's'), entry('b', undefined, 's')), 'a', 'fly')
    .exercises[0];
  assert.equal(after.exercise_id, 'fly');
  assert.equal(after.rest_seconds, null);
  assert.equal(after.superset_id, 's');
  assert.deepEqual(
    after.sets.map((s) => [s.id, s.tag, s.weight_kg, s.reps]),
    [
      ['a1', 'warmup', null, null],
      ['a2', 'normal', null, null],
    ],
  );
});

test('a superset takes in all of the one it joins, and nothing is left in one alone', () => {
  const d = draft(entry('a'), entry('b', undefined, 's'), entry('c', undefined, 's'), entry('d'));
  const joined = withJoined(d, 'a', 'b');
  const [a, b, c, other] = groups(joined);
  assert.ok(a);
  assert.deepEqual([b, c, other], [a, a, null]);
  assert.deepEqual(groups(withoutExercise(d, 'b')), [null, null, null]);
  assert.deepEqual(groups(withParted(d, 'c')), [null, null, null, null]);
  assert.deepEqual(groups(withParted(joined, 'a')), [null, a, a, null]);
  assert.equal(withJoined(d, 'a', 'z'), d);
});

test('one more set is as the last, and a normal one', () => {
  const d = draft(entry('a', [{ ...set('a1', 60, 5), tag: 'failure' }]), entry('b', []));
  const more = withOneMore(d, 'a').exercises[0].sets[1];
  assert.deepEqual([more.tag, more.weight_kg, more.reps], ['normal', 60, 5]);
  assert.notEqual(more.id, 'a1');
  assert.deepEqual(
    withOneMore(d, 'b').exercises[1].sets.map((s) => [s.weight_kg, s.reps]),
    [[null, null]],
  );
});

test('a set that was taken away goes back where it was, into the draft as it is by then', () => {
  const d = draft(entry('a', [set('a1'), set('a2'), set('a3')]), entry('b'));
  const { draft: without, back } = withoutSet(d, 'a2');
  assert.deepEqual(
    without.exercises[0].sets.map((s) => s.id),
    ['a1', 'a3'],
  );
  const later = withMoved(withSet(without, 'a3', { reps: 3 }), 'a', 1);
  const put = back(later).exercises[1];
  assert.deepEqual(
    put.sets.map((s) => [s.id, s.reps]),
    [
      ['a1', 8],
      ['a2', 8],
      ['a3', 3],
    ],
  );
  // Once is enough, and not at all once its exercise has gone.
  assert.deepEqual(back(back(later)), back(later));
  assert.equal(back(withoutExercise(without, 'a')).exercises.length, 1);
  assert.equal(withoutSet(d, 'gone').draft, d);
});

test('the keys go on through a set, its exercise and then the next one', () => {
  const exercises = new Map<string, Pick<Exercise, 'kind' | 'equipment'>>([
    ['xa', { kind: 'weight_reps', equipment: 'barbell' }],
    ['xb', { kind: 'duration', equipment: 'bodyweight' }],
    ['xd', { kind: 'bodyweight_reps', equipment: 'bodyweight' }],
  ]);
  // One whose exercise isn't there, or that has no sets, is passed over.
  const d = draft(entry('a'), entry('c'), entry('b', [set('b1', null, null)]), entry('d', [set('d1', null)]));
  const from = (setId: string, field: 'weight' | 'reps' | 'time') => cellAfter(d, exercises, { setId, field });
  assert.deepEqual(from('a1', 'weight'), { cell: { setId: 'a1', field: 'reps' }, onto: 'field' });
  assert.deepEqual(from('a1', 'reps'), { cell: { setId: 'a2', field: 'weight' }, onto: 'set' });
  assert.deepEqual(from('a2', 'reps'), { cell: { setId: 'b1', field: 'time' }, onto: 'exercise' });
  assert.deepEqual(from('b1', 'time'), { cell: { setId: 'd1', field: 'reps' }, onto: 'exercise' });
  assert.equal(from('d1', 'reps'), null);
  assert.equal(from('gone', 'reps'), null);
  assert.equal(withExercise(d, 'a', { rest_seconds: 30 }).exercises[0].rest_seconds, 30);
});
