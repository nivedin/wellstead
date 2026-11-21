/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { readWatchHeart, readWatchWorkout, WATCH_VERSION } from './watch-sync';

const doc = { id: 'w', name: 'Push', exercises: [] };

describe('readWatchWorkout', () => {
  it('reads a workout from a watch app older than versions, and one of this version', () => {
    assert.equal(readWatchWorkout(JSON.stringify(doc))?.id, 'w');
    assert.equal(readWatchWorkout(JSON.stringify({ ...doc, v: WATCH_VERSION }))?.id, 'w');
  });

  it('keeps keys it doesn’t know, which a newer watch app may add', () => {
    assert.equal(readWatchWorkout(JSON.stringify({ ...doc, mood: 'good' }))?.id, 'w');
  });

  it('leaves a workout from a newer version alone', () => {
    assert.equal(readWatchWorkout(JSON.stringify({ ...doc, v: WATCH_VERSION + 1 })), null);
  });

  it('leaves alone what isn’t a workout', () => {
    assert.equal(readWatchWorkout('{'), null);
    assert.equal(readWatchWorkout('null'), null);
    assert.equal(readWatchWorkout('{"id":"w"}'), null);
  });
});

describe('readWatchHeart', () => {
  const heart = { workout_id: 'w', samples: [[1000, 120]] };

  it('reads heart rate from a watch older than versions, and one of this version, keeping unknown keys', () => {
    assert.equal(readWatchHeart(JSON.stringify(heart))?.workout_id, 'w');
    assert.equal(readWatchHeart(JSON.stringify({ ...heart, v: WATCH_VERSION, source: 'ppg' }))?.samples.length, 1);
  });

  it('leaves heart rate from a newer version alone', () => {
    assert.equal(readWatchHeart(JSON.stringify({ ...heart, v: WATCH_VERSION + 1 })), null);
  });

  it('leaves alone what isn’t heart rate', () => {
    assert.equal(readWatchHeart('{'), null);
    assert.equal(readWatchHeart('null'), null);
    assert.equal(readWatchHeart(JSON.stringify({ samples: [] })), null);
    assert.equal(readWatchHeart(JSON.stringify({ workout_id: 'w', samples: {} })), null);
  });
});
