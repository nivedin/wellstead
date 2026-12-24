/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseLibrary } from '@/db/exercise-library';

import { clipNames, exerciseClip } from './exercise-clips';
import { clips } from './motion/clips';

describe('exercise clips', () => {
  it('gives each named library exercise a clip that exists', () => {
    const names = new Set(exerciseLibrary.map((e) => e.name));
    assert.deepEqual(clipNames.filter((n) => !names.has(n)), []);
    assert.deepEqual(clipNames.filter((n) => !exerciseClip(n)), []);
    assert.equal(exerciseClip('bench press barbell')?.id, 'bench_press');
    assert.equal(exerciseClip('Hack Squat (Machine)'), null);
  });

  it('shows every clip on some exercise', () => {
    const shown = new Set(clipNames.map((n) => exerciseClip(n)?.id));
    assert.deepEqual(clips.filter((c) => !shown.has(c.id)).map((c) => c.id), []);
  });
});
