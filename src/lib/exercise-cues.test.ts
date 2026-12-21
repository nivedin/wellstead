/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseLibrary } from '@/db/exercise-library';

import { cueNames, exerciseCues } from './exercise-cues';

describe('exercise cues', () => {
  it('has three cues for every library exercise, and none for a name it doesn’t know', () => {
    const missing = exerciseLibrary.filter((e) => exerciseCues(e.name)?.length !== 3).map((e) => e.name);
    assert.deepEqual(missing, []);
    assert.equal(exerciseCues('My Own Exercise'), null);
    assert.deepEqual(exerciseCues('bench press barbell'), exerciseCues('Bench Press (Barbell)'));
  });

  it('writes cues only for exercises in the library', () => {
    const names = new Set(exerciseLibrary.map((e) => e.name));
    assert.deepEqual(cueNames.filter((n) => !names.has(n)), []);
  });
});
