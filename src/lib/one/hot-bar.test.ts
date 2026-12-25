/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HUNG, RESTING, spot } from './camera';
import { barLeft, hotBar } from './hot-bar';
import { inHands } from './lifts';

const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

describe('hotBar', () => {
  it('starts where the lift left the bar', () => {
    for (const lift of ['bench', 'row'] as const) {
      const bar = hotBar(barLeft(lift), 0);
      const middle = inHands(lift, 0);
      near(bar.x, middle.x, 1e-9);
      near(bar.y, middle.y, 1e-9);
      // Another place along the bar lies on its line.
      const p = inHands(lift, 0.4);
      near((p.x - bar.x) * bar.dy, (p.y - bar.y) * bar.dx, 0.5);
      assert.ok(bar.dx > 0, 'it runs from left to right');
    }
  });

  it('ends over the rest, 326 down the stage', () => {
    const bar = hotBar(barLeft('bench'), 1);
    const middle = spot(RESTING, ...HUNG);
    near(bar.x, middle.x, 1e-9);
    near(bar.y, 326, 1e-6);
    near(bar.half, 276 * 0.0143, 0.01);
    assert.deepEqual(hotBar(barLeft(null), 0), bar);
  });

  it('is thicker at the end that is nearer', () => {
    // In the hands its left end is the near one.
    assert.ok(hotBar(barLeft('bench'), 0).grows < 0);
  });
});
