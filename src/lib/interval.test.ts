/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { intervalAt, intervalChanges, intervalLength } from './interval';

const plan = { work: 40, rest: 20, rounds: 3 };
const s = 1000;

describe('intervalLength', () => {
  it('has no rest after the last round', () => {
    assert.equal(intervalLength(plan), 160);
    assert.equal(intervalLength({ work: 30, rest: 0, rounds: 4 }), 120);
  });
});

describe('intervalAt', () => {
  it('starts on round one of work', () => {
    assert.deepEqual(intervalAt(plan, 0), { phase: 'work', round: 1, length: 40, remaining: 40 });
  });

  it('counts down within a phase', () => {
    assert.deepEqual(intervalAt(plan, 12.5 * s), { phase: 'work', round: 1, length: 40, remaining: 27.5 });
  });

  it('moves to rest, then the next round, on the exact second', () => {
    assert.deepEqual(intervalAt(plan, 40 * s), { phase: 'rest', round: 1, length: 20, remaining: 20 });
    assert.deepEqual(intervalAt(plan, 60 * s), { phase: 'work', round: 2, length: 40, remaining: 40 });
    assert.deepEqual(intervalAt(plan, 145 * s), { phase: 'work', round: 3, length: 40, remaining: 15 });
  });

  it('finishes without a last rest', () => {
    assert.equal(intervalAt(plan, 159.9 * s).phase, 'work');
    assert.deepEqual(intervalAt(plan, 160 * s), { phase: 'done', round: 3, length: 0, remaining: 0 });
    assert.equal(intervalAt(plan, 999 * s).phase, 'done');
  });

  it('skips rest when there is none', () => {
    const noRest = { work: 30, rest: 0, rounds: 2 };
    assert.deepEqual(intervalAt(noRest, 30 * s), { phase: 'work', round: 2, length: 30, remaining: 30 });
  });
});

describe('intervalChanges', () => {
  it('lists each change after the start', () => {
    assert.deepEqual(intervalChanges({ work: 40, rest: 20, rounds: 2 }), [
      { at: 40, phase: 'rest', round: 1 },
      { at: 60, phase: 'work', round: 2 },
      { at: 100, phase: 'done', round: 2 },
    ]);
  });

  it('leaves out rests of no length', () => {
    assert.deepEqual(intervalChanges({ work: 30, rest: 0, rounds: 2 }), [
      { at: 30, phase: 'work', round: 2 },
      { at: 60, phase: 'done', round: 2 },
    ]);
  });
});
