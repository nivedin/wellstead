/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { bodyMuscles } from '../muscle-progress';
import { standOf } from './stand';

const bench = { name: 'Bench Press (Barbell)', muscle: 'chest' as const, sets: 3 };
const row = { name: 'Bent Over Row (Barbell)', muscle: 'back' as const, sets: 4 };
const squat = { name: 'Squat (Barbell)', muscle: 'quads' as const, sets: 4 };
const curl = { name: 'Lying Leg Curl (Machine)', muscle: 'hamstrings' as const, sets: 8 };

describe('standOf', () => {
  it('turns the body to what works, and looks at it', () => {
    const push = standOf([bench]);
    assert.equal(push.facing, 0);
    assert.deepEqual(push.framing, { up: 0, closer: 1.06, hips: false });
    assert.equal(push.glow[bodyMuscles.indexOf('chest')], 1);
    assert.equal(standOf([row]).facing, Math.PI);
    assert.equal(standOf([row]).framing.hips, false);
  });

  it('looks at the legs from the hips down, on the side that does most', () => {
    assert.deepEqual([standOf([squat]).facing, standOf([squat]).framing.hips], [0, true]);
    assert.deepEqual([standOf([squat, curl]).facing, standOf([squat, curl]).framing.hips], [Math.PI, true]);
  });

  it('sees all of it for the whole body, and for nothing yet', () => {
    const all = standOf([bench, row, squat]).framing;
    assert.ok(all.closer < 1 && !all.hips);
    const none = standOf([]);
    assert.deepEqual(none.framing, all);
    assert.equal(none.facing, 0);
    assert.equal(Math.max(...none.glow), 0);
    // A run trains no one muscle.
    assert.deepEqual(standOf([{ name: 'Running', muscle: 'cardio', sets: 1 }]).framing, all);
  });
});
