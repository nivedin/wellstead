/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { focusOn, workoutFocus } from './workout-focus';

describe('workoutFocus', () => {
  it('is null until an exercise is moved to', () => {
    assert.equal(workoutFocus('none'), null);
  });

  // A trainer goes from one client's workout to another's and back.
  it('keeps each workout’s place while others are moved in', () => {
    focusOn('maya', 'squat');
    focusOn('arjun', 'row');
    assert.equal(workoutFocus('maya')?.entryId, 'squat');
    assert.equal(workoutFocus('arjun')?.entryId, 'row');
  });

  it('goes back to the one before for an undo, in its own workout alone', () => {
    focusOn('maya', 'squat');
    const back = focusOn('maya', 'press');
    focusOn('arjun', 'curl');
    back();
    assert.equal(workoutFocus('maya')?.entryId, 'squat');
    assert.equal(workoutFocus('arjun')?.entryId, 'curl');
    const nowhere = focusOn('zoë', 'plank');
    nowhere();
    assert.equal(workoutFocus('zoë'), null);
  });
});
