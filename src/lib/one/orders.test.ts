/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { nextJob, orderOf, spare, type Progress } from './orders';

const squat = orderOf({ name: 'Squat (Barbell)', muscle: 'quads' }, [20], 'kg', true);
const curl = orderOf({ name: 'Bicep Curl (Dumbbell)', muscle: 'biceps' }, [], 'kg', true);

describe('orderOf', () => {
  it('is another picture for other plates and by day, and the same for the same', () => {
    const { exercise } = squat;
    const keys = [squat, orderOf(exercise, [20, 5], 'kg', true), orderOf(exercise, [20], 'lb', true), orderOf(exercise, [20], 'kg', false)];
    assert.equal(new Set(keys.map((o) => o.key)).size, 4);
    assert.equal(orderOf(exercise, [20], 'kg', true).key, squat.key);
  });

  it('is one picture in both units while the bar is empty', () => {
    assert.equal(orderOf(curl.exercise, [], 'lb', true).key, curl.key);
  });
});

describe('nextJob', () => {
  const job = (got: Record<string, Progress>, reps = true) => nextJob([squat, curl], (key) => got[key] ?? 'none', reps);

  it("draws what's on the screen, then its rep, then what comes after", () => {
    assert.deepEqual(job({}), { order: squat, kind: 'still' });
    assert.deepEqual(job({ [squat.key]: 'quick' }), { order: squat, kind: 'still' });
    assert.deepEqual(job({ [squat.key]: 'still' }), { order: squat, kind: 'rep' });
    assert.deepEqual(job({ [squat.key]: 'rep' }), { order: curl, kind: 'still' });
    assert.equal(job({ [squat.key]: 'rep', [curl.key]: 'still' }), null);
  });

  it('leaves the rep out where a phone is too slow for it', () => {
    assert.deepEqual(job({ [squat.key]: 'still' }, false), { order: curl, kind: 'still' });
  });

  it('has nothing to do without orders', () => {
    assert.equal(nextJob([], () => 'none', true), null);
  });
});

describe('spare', () => {
  it("lets the oldest go and never one that's asked for", () => {
    assert.deepEqual(spare(['a', squat.key, 'b', 'c'], [squat], 2), ['a']);
    assert.deepEqual(spare(['a', 'b'], [squat], 2), []);
    assert.deepEqual(spare([squat.key, 'a'], [squat], 0), ['a']);
  });
});
