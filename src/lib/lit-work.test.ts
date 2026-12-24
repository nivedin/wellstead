/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseLibrary } from '../db/exercise-library';

import { litWork } from './lit-work';
import { bodyMuscles, facingOf } from './muscle-progress';

const own = (muscle: (typeof bodyMuscles)[number], sets = 3) => ({ name: `My ${muscle}`, muscle, sets });

describe('litWork', () => {
  it('lights every muscle there is, facing the side it is on', () => {
    for (const [i, muscle] of bodyMuscles.entries()) {
      const { heats, back } = litWork([own(muscle)]);
      assert.equal(heats[i], 1, muscle);
      assert.equal(back, facingOf(muscle) !== 0, muscle);
    }
  });

  it('lights something for every exercise in the library but cardio', () => {
    for (const { name, muscle } of exerciseLibrary) {
      const { heats } = litWork([{ name, muscle, sets: 3 }]);
      assert.equal(heats.length, bodyMuscles.length);
      assert.ok(heats.every((heat) => heat >= 0 && heat <= 1), name);
      assert.equal(heats.some((heat) => heat > 0), muscle !== 'cardio', name);
    }
  });

  it('shows the one that did the most brightest, and the least still visibly', () => {
    const { heats } = litWork([own('chest', 12), own('triceps', 1)]);
    assert.equal(heats[bodyMuscles.indexOf('chest')], 1);
    const least = heats[bodyMuscles.indexOf('triceps')];
    assert.ok(least >= 0.25 && least < 0.4);
  });

  it('shows the whole body once the legs did a good share, and not for the little a pull asks of them', () => {
    assert.equal(litWork([own('chest'), own('abs')]).whole, false);
    assert.equal(litWork([own('chest'), own('calves')]).whole, true);
    assert.equal(litWork([own('back', 9), own('biceps', 6), own('glutes', 2)]).whole, false);
  });

  it('always shows the legs when a muscle below the waist did the most alone', () => {
    for (const muscle of ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'] as const) {
      assert.equal(litWork([own(muscle)]).whole, true, muscle);
    }
  });

  it('lights the whole body for full-body work, and none of it for cardio or nothing', () => {
    const full = litWork([{ name: 'My circuit', muscle: 'full_body', sets: 3 }]);
    assert.ok(full.heats.every((heat) => heat > 0));
    assert.equal(full.whole, true);
    for (const work of [litWork([{ name: 'My run', muscle: 'cardio', sets: 1 }]), litWork([])]) {
      assert.ok(work.heats.every((heat) => heat === 0));
      assert.equal(work.whole, true);
    }
  });

  it('counts an exercise with no sets yet', () => {
    assert.equal(litWork([own('quads', 0)]).heats[bodyMuscles.indexOf('quads')], 1);
  });
});
