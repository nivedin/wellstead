/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dialAngle, dialDrag, dialSeconds, dialStep } from './dial';

const quarter = Math.PI / 2;

describe('rest dial', () => {
  it('reads a touch as an angle from the top, clockwise', () => {
    assert.equal(dialAngle(0, -10), 0);
    assert.equal(dialAngle(10, 0), quarter);
    assert.equal(dialAngle(0, 10), Math.PI);
    assert.equal(dialAngle(-10, 0), 3 * quarter);
  });

  it('turns an angle into a time on a whole tick', () => {
    assert.equal(dialSeconds(quarter, 0), 75);
    assert.equal(dialSeconds(Math.PI, 0), 150);
    assert.equal(dialSeconds(quarter + 0.01, 0), 75);
  });

  it('reads the top as whichever end is nearer', () => {
    assert.equal(dialSeconds(0.01, 30), 0);
    assert.equal(dialSeconds(0.01, 280), 300);
    assert.equal(dialSeconds(2 * Math.PI - 0.01, 30), 0);
  });

  it('follows a drag the short way round', () => {
    assert.equal(dialDrag(75, quarter, Math.PI, 0), 150);
    assert.equal(dialDrag(150, Math.PI, quarter, 0), 75);
  });

  it('stops at either end instead of jumping across the top', () => {
    // Clockwise past the top from 4:50.
    assert.equal(dialDrag(290, 2 * Math.PI - 0.2, 0.3, 0), 300);
    // Anticlockwise past the top from 0:10.
    assert.equal(dialDrag(10, 0.2, 2 * Math.PI - 0.3, 0), 0);
    assert.equal(dialDrag(10, 0.2, 2 * Math.PI - 0.3, 5), 5);
  });

  it('lands on whole ticks', () => {
    assert.equal(dialStep(87.4), 85);
    assert.equal(dialStep(87.6), 90);
  });
});
