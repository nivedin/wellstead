/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { landing, stretched } from './ruler';

describe('ruler', () => {
  it('goes with the finger between its ends, and only some of the way past them', () => {
    assert.equal(stretched(12.4, 0, 60), 12.4);
    assert.equal(stretched(-4, 0, 60), -1);
    assert.equal(stretched(64, 0, 60), 61);
  });

  it('stops on a whole step, the nearest when it was let go of standing still', () => {
    assert.equal(landing(12.4, 0, 0, 60), 12);
    assert.equal(landing(12.6, 0, 0, 60), 13);
    assert.equal(landing(12.4, NaN, 0, 60), 12);
  });

  it('is carried on by a flick, and never past an end', () => {
    assert.equal(landing(20, 50, 0, 60), 28);
    assert.equal(landing(20, -50, 0, 60), 12);
    assert.equal(landing(58, 400, 0, 60), 60);
    assert.equal(landing(3, -400, 1, 60), 1);
    assert.equal(landing(-1, 0, 0, 60), 0);
  });
});
