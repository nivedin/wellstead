/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { muscleSplit } from './muscle-split';

describe('muscleSplit', () => {
  it('shares working sets between main muscles, largest first', () => {
    const split = muscleSplit([
      { exercise: { muscle: 'chest' }, sets: [{ tag: 'warmup' }, { tag: 'normal' }, { tag: 'normal' }] },
      { exercise: { muscle: 'shoulders' }, sets: [{ tag: 'normal' }, { tag: 'drop' }, { tag: 'failure' }] },
      { exercise: { muscle: 'chest' }, sets: [{ tag: 'normal' }] },
      { exercise: { muscle: 'triceps' }, sets: [{ tag: 'warmup' }] },
    ]);
    assert.deepEqual(split, [
      { muscle: 'chest', share: 0.5 },
      { muscle: 'shoulders', share: 0.5 },
    ]);
  });

  it('is empty with no working sets', () => {
    assert.deepEqual(muscleSplit([]), []);
  });
});
