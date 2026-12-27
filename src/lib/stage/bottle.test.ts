import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { sloshAt, surfaceAt } from './bottle';

describe('the bottle', () => {
  it('fills from its foot to its shoulder', () => {
    const levels = [0, 0.25, 0.5, 0.75, 1].map(surfaceAt);
    levels.slice(1).forEach((now, i) => assert.ok(now.y < levels[i].y - 40, 'higher with more in it'));
    // Its top is seen less from above the higher it stands.
    levels.slice(1).forEach((now, i) => assert.ok(now.down < levels[i].down));
    levels.forEach(({ x, across }) => {
      assert.ok(Math.abs(x - 195) < 0.01);
      assert.ok(across > 64 && across < 70);
    });
  });

  it('holds no more than the goal', () => {
    assert.deepEqual(surfaceAt(1.4), surfaceAt(1));
    assert.deepEqual(surfaceAt(-1), surfaceAt(0));
  });

  it('settles', () => {
    assert.equal(sloshAt(0), 0);
    assert.equal(sloshAt(1), 0);
    const most = (from: number, to: number) =>
      Math.max(...Array.from({ length: 50 }, (_, i) => Math.abs(sloshAt(from + ((to - from) * i) / 50))));
    assert.ok(most(0, 0.3) > 2);
    assert.ok(most(0.7, 1) < 0.4);
  });
});
