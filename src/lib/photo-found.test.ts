import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { Exercise } from '../db/types';

import { doubtWords, missingIn, place, settle, settled, sharedRest, type Found } from './photo-found';
import type { PhotoExercise, PhotoProgram } from './photo-protocol';

const exercise = (id: string, name: string) => ({ id, name, kind: 'weight_reps' }) as Exercise;
const library = [exercise('b', 'Bench Press (Barbell)'), exercise('d', 'Bench Press (Dumbbell)'), exercise('r', 'Bent-Over Row (Barbell)')];
const set = { tag: 'normal' as const, reps: 8, reps_high: null, weight_kg: null, seconds: null, percent: null };
const read = (over: Partial<PhotoExercise>): PhotoExercise => ({
  line: 'Bench 3x8',
  exercise: 0,
  sets: [set, set, set],
  rest_seconds: 90,
  superset: null,
  note: null,
  doubt: null,
  box: null,
  unsure: null,
  ...over,
});
const program = (...exercises: PhotoExercise[]): PhotoProgram => ({
  name: 'Upper A',
  workouts: [{ name: 'Upper A', exercises, box: null }],
  week: [],
});
const found = (...exercises: PhotoExercise[]): Found => ({ program: program(...exercises), library });
const none = { other: [], picked: {} };

describe('settle', () => {
  test('matches each exercise, and leaves out what matched none', () => {
    const [list] = settle(found(read({}), read({ exercise: null })), none);
    assert.deepEqual(list.map((e) => e.exercise?.id ?? null), ['b', null]);
    assert.equal(missingIn(list), 1);
  });

  test('reads a doubt the other way, and takes what was chosen by hand over either', () => {
    const doubt = read({ unsure: { what: 'reps', other: 6, box: null } });
    const which = read({ unsure: { what: 'exercise', other: 2, box: null } });
    const other = [place(0, 0), place(0, 1)];
    const [list] = settle(found(doubt, which), { other, picked: {} });
    assert.deepEqual(list[0].read.sets.map((s) => s.reps), [6, 6, 6]);
    assert.equal(list[1].exercise?.id, 'r');
    const [chosen] = settle(found(doubt, which), { other, picked: { [place(0, 1)]: library[1] } });
    assert.equal(chosen[1].exercise?.id, 'd');
  });

  test('what’s saved is what it’s been settled to', () => {
    const it = found(read({ unsure: { what: 'sets', other: 5, box: null } }));
    const saved = settled(it.program, settle(it, { other: [place(0, 0)], picked: {} }));
    assert.equal(saved.workouts[0].exercises[0].sets.length, 5);
    assert.equal(saved.workouts[0].name, 'Upper A');
  });
});

test('a rest is said once when every exercise has it', () => {
  assert.equal(sharedRest(settle(found(read({}), read({})), none)[0]), 90);
  assert.equal(sharedRest(settle(found(read({}), read({ rest_seconds: 60 })), none)[0]), null);
  assert.equal(sharedRest(settle(found(read({ rest_seconds: null })), none)[0]), null);
});

test('a doubt says both ways it may be read', () => {
  const words = (what: 'sets' | 'reps' | 'weight' | 'exercise', other: number, over: Partial<PhotoExercise> = {}) =>
    doubtWords(read({ unsure: { what, other, box: null }, ...over }), library, 'kg');
  assert.deepEqual(words('reps', 6), ['8 reps', '6 reps']);
  assert.deepEqual(words('sets', 1), ['3 sets', '1 set']);
  assert.deepEqual(words('weight', 60, { sets: [{ ...set, weight_kg: 80 }] }), ['80 kg', '60 kg']);
  assert.deepEqual(words('exercise', 2), ['Bench Press', 'Bent-Over Row']);
  assert.deepEqual(words('exercise', 1), ['Bench Press (Barbell)', 'Bench Press (Dumbbell)']);
  assert.equal(words('weight', 60), null);
  assert.equal(doubtWords(read({}), library, 'kg'), null);
});
