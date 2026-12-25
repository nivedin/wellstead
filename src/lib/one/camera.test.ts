/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BESIDE, HELD, hull, HUNG, RESTING, ring, spot, warp } from './camera';

const close = (a: number, b: number, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

describe('spot', () => {
  it('puts the bar where the pictures have it', () => {
    // Measured from the approved page, which draws with the same numbers.
    const rest = spot(RESTING, ...HUNG);
    close(rest.x, 195);
    close(rest.y, 326);
    close(rest.k, 276);
    const [near, far] = [spot(BESIDE, 1.09, HELD[1], HELD[2]), spot(BESIDE, -1.09, HELD[1], HELD[2])];
    assert.ok(near.x < far.x && near.k > far.k, 'the near end is on the left, and larger');
  });
});

describe('hull', () => {
  it('goes round the outside, in order, leaving out what is inside', () => {
    const at = (x: number, y: number) => ({ x, y, k: 1 });
    const outline = hull([at(0, 0), at(5, 5), at(10, 0), at(10, 10), at(4, 6), at(0, 10), at(5, 0)]);
    assert.deepEqual(
      outline.map(({ x, y }) => `${x},${y}`),
      ['0,0', '10,0', '10,10', '0,10'],
    );
  });

  it('holds both ends of the sleeve', () => {
    const [near, far] = [ring(0.7, 0.025), ring(1.09, 0.03)];
    const outline = hull([...near, ...far]);
    const area = (points: { x: number; y: number }[]) =>
      points.reduce((sum, p, i) => sum + p.x * points[(i + 1) % points.length].y - points[(i + 1) % points.length].x * p.y, 0) / 2;
    assert.ok(outline.length > 8);
    assert.ok(Math.abs(area(outline)) > Math.abs(area(near)) + 100);
  });
});

describe('warp', () => {
  it('carries the corners of the sheet to their places', () => {
    const to = [
      { x: 10, y: 20, k: 1 },
      { x: 200, y: 5, k: 1 },
      { x: 210, y: 120, k: 1 },
      { x: 0, y: 100, k: 1 },
    ] as const;
    const m = warp(390, 200, to);
    const at = (x: number, y: number) => {
      const w = m[6] * x + m[7] * y + m[8];
      return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
    };
    [at(0, 0), at(390, 0), at(390, 200), at(0, 200)].forEach(([x, y], i) => {
      close(x, to[i].x, 1e-6);
      close(y, to[i].y, 1e-6);
    });
  });
});
