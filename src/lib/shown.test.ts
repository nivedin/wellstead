/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Muscle } from '@/db/types';

import { liftShown, startOf, workoutShown } from './shown';

const from = (name: string, muscle: Muscle) => startOf(liftShown({ name, muscle }));

describe('startOf', () => {
  it('keeps what a lift trains in the picture', () => {
    for (const [name, muscle] of [
      ['Bench Press (Barbell)', 'chest'],
      ['Lat Pulldown (Cable)', 'back'],
      ['Biceps Curl (Dumbbell)', 'biceps'],
      ['Lateral Raise (Dumbbell)', 'shoulders'],
    ] as const)
      assert.equal(from(name, muscle), 0, name);
    assert.ok(from('Crunch', 'abs') >= 0.05);
    assert.ok(from('Squat (Barbell)', 'quads') >= 0.2);
    assert.ok(from('Calf Raise', 'calves') > from('Squat (Barbell)', 'quads'));
  });

  it('goes between them for all of the body, and starts at the top with nothing lit', () => {
    const whole = startOf(workoutShown([{ name: 'Squat (Barbell)', muscle: 'quads', sets: 3 }, { name: 'Bench Press (Barbell)', muscle: 'chest', sets: 3 }]));
    assert.ok(whole > 0.05 && whole < 0.25, String(whole));
    assert.equal(startOf(workoutShown([])), 0);
    assert.equal(startOf({ of: 'seat', glow: [] }), 0);
  });
});
