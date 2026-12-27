/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { nearest, startsOver, threadOf } from './thread';

const points = (...values: number[]) => values.map((value, i) => ({ at: i * 10, value }));
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} isn't ${b}`);

describe('threadOf', () => {
  it('places points by their days, high ones high, inside its box', () => {
    const { path, at } = threadOf(points(90, 100, 95), 350, 104, 0.055);
    assert.equal(path.split('C').length, 3);
    assert.deepEqual(at.map(({ x }) => x), [5, 172, 339]);
    assert.deepEqual(at.map(({ y }) => y), [90, 26, 58]);
  });

  it('draws a small change as a small one', () => {
    const { at } = threadOf(points(100, 101), 350, 104, 0.055);
    // One of the five and a half the box is tall for, about its middle.
    near(at[0].y - at[1].y, 64 / 5.5275);
    near((at[0].y + at[1].y) / 2, 58);
  });

  it('runs along the middle when nothing changed', () => {
    const { path, at } = threadOf(points(60, 60, 60), 350, 104, 0.055);
    at.forEach(({ y }) => near(y, 58));
    assert.ok(!path.includes('NaN'));
    assert.ok(!threadOf(points(0, 0), 350, 104, 0.055).path.includes('NaN'));
  });

  it('is a point at its end for a single day', () => {
    const [only, ...more] = threadOf([{ at: 5, value: 80 }], 350, 104, 0.055).at;
    assert.equal(more.length, 0);
    assert.equal(only.x, 339);
    near(only.y, 58);
  });
});

describe('a finger on it', () => {
  const { at } = threadOf(points(90, 100, 95), 350, 104, 0.055);
  it('reads the closest day', () => {
    assert.deepEqual([-20, 80, 100, 255, 256, 999].map((x) => nearest(at, x)), [0, 0, 1, 1, 2, 2]);
  });
});

describe('what it started at', () => {
  it('is over the line', () => {
    assert.equal(startsOver(threadOf(points(90, 100, 95), 350, 104, 0.055).at), 84);
    // It goes straight up from there.
    const steep = [{ at: 0, value: 90 }, { at: 1, value: 100 }, { at: 100, value: 95 }];
    assert.equal(startsOver(threadOf(steep, 350, 104, 0.055).at), 20);
  });
});
