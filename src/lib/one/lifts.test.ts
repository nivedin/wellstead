/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { handover } from './handover';
import { barAt, inHands, numberDrop, withBar } from './lifts';

const near = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

/** Where the moves take a place. */
const through = (moves: ReturnType<typeof withBar>, x: number, y: number) => {
  for (const move of [...moves].reverse()) {
    if ('translateX' in move) x += move.translateX;
    else if ('translateY' in move) y += move.translateY;
    else [x, y] = [x * move.scale, y * move.scale];
  }
  return [x, y];
};

describe('barAt', () => {
  it('starts in the hands and moves without a jump', () => {
    for (const lift of ['bench', 'row'] as const) {
      assert.deepEqual(barAt(lift, 0), { y: 0.45, z: 1.1 });
      for (let p = 0.02; p <= 1; p += 0.02) near(barAt(lift, p).z, barAt(lift, p - 0.02).z, 0.008);
    }
    assert.ok(barAt('bench', 1).z < 0.8, 'down to the chest');
    assert.ok(barAt('row', 1).z > 1.4, 'up to the body');
  });
});

describe('withBar', () => {
  it('leaves the bar where it is held', () => {
    const [x, y] = through(withBar('bench', 0.672, 0), 40, 50);
    near(x, 40);
    near(y, 50);
  });

  it("puts the row's plates where its bar is", () => {
    const held = inHands('bench', 0.672);
    const [x, y] = through(withBar('row', 0.672, 0), held.x, held.y);
    const row = inHands('row', 0.672);
    near(x, row.x);
    near(y, row.y);
  });
});

describe('numberDrop', () => {
  it('rides the bench bar down, and barely stirs on the row', () => {
    near(numberDrop('bench', 0), 0);
    assert.ok(numberDrop('bench', 1) > 60);
    assert.ok(Math.abs(numberDrop('row', 1)) < 25);
  });
});

describe('handover', () => {
  it('shows the rep of a logged set before the next scene', () => {
    const logged = handover('lift', 'rest', true, false);
    assert.equal(logged.rep, 640);
    assert.equal(logged.gone, 1020);
    assert.equal(handover('lift', 'lift', true, false).into.scene.wait, 930);
  });

  it('waits for nothing when nothing was logged, or with Reduce Motion', () => {
    assert.equal(handover('lift', 'figure', false, false).rep, 0);
    assert.equal(handover('lift', 'rest', true, true).rep, 0);
    assert.equal(handover('rest', 'lift', false, false).gone, 420);
  });
});
