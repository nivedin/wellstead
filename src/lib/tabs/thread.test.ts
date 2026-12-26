/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { threadOf } from './thread';

const points = (...values: number[]) => values.map((value, i) => ({ at: i * 10, value }));

describe('threadOf', () => {
  it('places points in time, high ones high, inside its box', () => {
    const { path, end } = threadOf(points(90, 95, 92), 0, 20, 165, 34);
    assert.ok(path.startsWith('M 1 29 C '));
    assert.equal(path.split('C').length, 3);
    assert.equal(end.x, 157);
    assert.ok(end.y > 5 && end.y < 29);
  });

  it('ends where the last one was, not at the end of its time', () => {
    assert.equal(threadOf(points(1, 2), 0, 20, 165, 34).end.x, 79);
  });

  it('runs along the middle when nothing changed', () => {
    const { path, end } = threadOf(points(60, 60), 0, 10, 165, 34);
    assert.equal(end.y, 17);
    assert.ok(!path.includes('NaN'));
  });

  it('is a point alone for a single one, and stays in its box for one from before', () => {
    assert.deepEqual(threadOf([{ at: 5, value: 1 }], 5, 5, 165, 34), { path: 'M 1 17', end: { x: 1, y: 17 } });
    assert.equal(threadOf([{ at: -50, value: 1 }, { at: 10, value: 2 }], 0, 10, 165, 34).path.split(' ')[1], '1');
  });
});
