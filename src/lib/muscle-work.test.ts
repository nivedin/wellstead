/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseLibrary } from '@/db/exercise-library';

import { isCompound, muscleWork } from './muscle-work';

describe('muscleWork', () => {
  it('counts the primary muscle in full and helpers at half a set', () => {
    assert.deepEqual(muscleWork('Bench Press (Barbell)', 'chest'), { chest: 1, triceps: 0.5, shoulders: 0.5 });
    assert.deepEqual(muscleWork('Pull-Up', 'back'), { back: 1, biceps: 0.5 });
    assert.deepEqual(muscleWork('Squat (Barbell)', 'quads'), { quads: 1, glutes: 0.5 });
  });

  it('leaves isolation work on its own muscle', () => {
    assert.deepEqual(muscleWork('Cable Fly', 'chest'), { chest: 1 });
    assert.deepEqual(muscleWork('Bicep Curl (Dumbbell)', 'biceps'), { biceps: 1 });
    assert.deepEqual(muscleWork('Straight-Arm Pulldown (Cable)', 'back'), { back: 1 });
    assert.equal(isCompound('Straight-Arm Pulldown (Cable)'), false);
    assert.deepEqual(muscleWork('Lat Pulldown (Machine)', 'back'), { back: 1, biceps: 0.5 });
    assert.equal(isCompound('Lat Pulldown (Machine)'), true);
  });

  it('reads a custom exercise by its name', () => {
    assert.deepEqual(muscleWork('my narrow bench', 'chest'), { chest: 1, triceps: 0.5, shoulders: 0.5 });
  });

  it('ignores a rule that does not involve the primary muscle', () => {
    assert.deepEqual(muscleWork('Upright Row', 'shoulders'), { shoulders: 1 });
    assert.deepEqual(muscleWork('Calf Press on Leg Press', 'calves'), { calves: 1 });
  });

  it('does not count cardio or full body as muscle work', () => {
    assert.deepEqual(muscleWork('Treadmill', 'cardio'), {});
    assert.deepEqual(muscleWork('Burpee', 'full_body'), {});
  });

  it('always gives a strength exercise in the library its primary muscle in full', () => {
    for (const e of exerciseLibrary) {
      if (e.muscle === 'cardio' || e.muscle === 'full_body') continue;
      assert.equal(muscleWork(e.name, e.muscle)[e.muscle], 1, e.name);
    }
  });
});
