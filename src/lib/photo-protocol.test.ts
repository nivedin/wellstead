import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { checkPhoto, isPhotoRequest, readOtherwise, type PhotoProgram, type PhotoRequest } from './photo-protocol';

const request: PhotoRequest = {
  photo: '/9j/AAAA',
  width: 1000,
  height: 500,
  unit: 'kg',
  exercises: [
    { name: 'Bench Press (Barbell)', muscle: 'chest', equipment: 'barbell', kind: 'weight_reps' },
    { name: 'Incline Bench Press (Barbell)', muscle: 'chest', equipment: 'barbell', kind: 'weight_reps' },
  ],
};

const written = (over: object = {}) => ({
  line: 'Bench 5x5',
  exercise: 0,
  sets: [
    { count: 1, tag: 'warmup', reps: 10, reps_high: null, seconds: null, weight: 40, unit: 'kg', percent: null },
    { count: 3, tag: 'normal', reps: 8, reps_high: 10, seconds: null, weight: 100, unit: 'kg', percent: null },
  ],
  rest_seconds: null,
  superset: null,
  note: null,
  doubt: null,
  box: [100, 100, 900, 150],
  unsure: null,
  ...over,
});
const answer = (exercise: object) => ({
  problem: 'none',
  name: 'Upper',
  workouts: [{ name: 'Upper', box: null, exercises: [exercise] }],
  week: [],
});
const read = (exercise: object) => (checkPhoto(answer(exercise), request) as PhotoProgram).workouts[0].exercises[0];

describe('isPhotoRequest', () => {
  test('takes a JPEG no larger than it says, and nothing else', () => {
    assert.ok(isPhotoRequest(request));
    assert.ok(!isPhotoRequest({ ...request, photo: 'iVBORw0KGgo=' }), 'a PNG');
    assert.ok(!isPhotoRequest({ ...request, photo: '/9j/<script>' }));
    assert.ok(!isPhotoRequest({ ...request, width: 4000 }));
    assert.ok(!isPhotoRequest({ ...request, height: 0 }));
    assert.ok(!isPhotoRequest({ ...request, exercises: [] }));
    assert.ok(!isPhotoRequest({ ...request, photo: `/9j/${'A'.repeat(4 * 1024 * 1024)}` }), 'too large');
  });
});

describe('checkPhoto', () => {
  test('reads its own answer again the same, as the phone does with the server’s', () => {
    const unsure = { what: 'weight', other: 110, unit: 'lb', box: [500, 100, 900, 150] };
    const first = checkPhoto(answer(written({ unsure })), request) as PhotoProgram;
    assert.equal(first.workouts[0].exercises[0].unsure?.other, 49.9);
    assert.deepEqual(checkPhoto(JSON.parse(JSON.stringify(first)), request), first);
  });

  test('says why there’s nothing, and never makes a workout of a photo that can’t be read', () => {
    assert.equal(checkPhoto({ ...answer(written()), problem: 'unreadable' }, request), 'unreadable');
    assert.equal(checkPhoto({ problem: 'not_program', name: '', workouts: [], week: [] }, request), 'not_program');
    assert.equal(checkPhoto({ ...answer(written()), workouts: [] }, request), 'not_program');
    assert.equal(checkPhoto('no', request), null);
  });

  test('keeps an exercise named with no sets, with one to fill in', () => {
    const { exercise, sets } = read(written({ sets: [] }));
    assert.equal(exercise, 0);
    assert.deepEqual(sets, [{ tag: 'normal', reps: null, reps_high: null, seconds: null, weight_kg: null, percent: null }]);
  });

  test('drops a place that’s off the photo or too small, and keeps the exercise', () => {
    for (const box of [[2000, 100, 3000, 150], [100, 100, 101, 101], [900, 100, 100, 150], [1, 2, 3], 'here', null]) {
      const exercise = read(written({ box }));
      assert.equal(exercise.box, null);
      assert.equal(exercise.exercise, 0);
    }
    assert.deepEqual(read(written({ box: [-20, 100, 1040, 150] })).box, { x: 0, y: 0.2, width: 1, height: 0.1 });
  });

  test('keeps only a doubt that would change something', () => {
    const doubt = (what: string, other: number, unit: string | null = null) =>
      read(written({ unsure: { what, other, unit, box: null } })).unsure;
    assert.deepEqual(doubt('reps', 6), { what: 'reps', other: 6, box: null });
    assert.equal(doubt('reps', 8), null);
    assert.equal(doubt('sets', 3), null);
    assert.deepEqual(doubt('sets', 5), { what: 'sets', other: 5, box: null });
    assert.equal(doubt('exercise', 0), null);
    assert.equal(doubt('exercise', 7), null);
    assert.deepEqual(doubt('exercise', 1), { what: 'exercise', other: 1, box: null });
    assert.equal(doubt('weight', 100, 'kg'), null);
    assert.equal(doubt('tempo', 3), null);
  });
});

describe('readOtherwise', () => {
  const settled = (what: string, other: number) => readOtherwise(read(written({ unsure: { what, other, unit: 'kg', box: null } })));
  const working = (e: ReturnType<typeof settled>) => e.sets.filter((s) => s.tag !== 'warmup');

  test('changes the working sets and leaves the warm-ups', () => {
    assert.deepEqual(working(settled('reps', 6)).map((s) => [s.reps, s.reps_high]), Array(3).fill([6, null]));
    assert.equal(settled('reps', 6).sets[0].reps, 10);
    assert.deepEqual(working(settled('weight', 60)).map((s) => s.weight_kg), [60, 60, 60]);
    assert.equal(settled('weight', 60).sets[0].weight_kg, 40);
  });

  test('takes sets away, or adds more like the last', () => {
    assert.equal(working(settled('sets', 2)).length, 2);
    const five = settled('sets', 5);
    assert.equal(working(five).length, 5);
    assert.equal(five.sets.length, 6);
    assert.equal(working(five)[4].reps, 8);
  });

  test('takes the other exercise', () => {
    assert.equal(settled('exercise', 1).exercise, 1);
  });
});
