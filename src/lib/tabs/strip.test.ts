/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dragged, letGo, middlesOf, nameAt, nameSeen, rowAt } from './strip';

const widths = [100, 200, 50];
const middles = middlesOf(widths);

describe('the row of names', () => {
  it('has them one after the other', () => assert.deepEqual(middles, [50, 226, 377]));

  it('is moved so the chosen one is in the middle, and between two of them in between', () => {
    assert.deepEqual([0, 1, 2].map((p) => rowAt(p, middles)), [-50, -226, -377]);
    assert.equal(rowAt(0.5, middles), -138);
  });

  it('is pulled a little past either end, and needs no one there', () => {
    assert.equal(rowAt(-0.25, middles), -10);
    assert.equal(rowAt(2.25, middles), -417);
    assert.equal(Math.abs(rowAt(0, [])), 0);
  });

  it('has the chosen one clear and the rest faint', () => {
    assert.equal(nameSeen(1, 1), 1);
    assert.equal(nameSeen(2, 1), 0.3);
    assert.ok(nameSeen(1, 1.5) > 0.5 && nameSeen(1, 1.5) < 0.52);
  });

  it('says whose name is under a finger', () => {
    assert.equal(nameAt(0, 1, middles, widths), 1);
    assert.equal(nameAt(99, 1, middles, widths), 1);
    assert.equal(nameAt(-130, 1, middles, widths), 0);
    assert.equal(nameAt(150, 1, middles, widths), 2);
    assert.equal(nameAt(190, 1, middles, widths), null);
    assert.equal(nameAt(-300, 1, middles, widths), null);
  });
});

describe('a finger on them', () => {
  it('moves them with it, and little past their ends', () => {
    assert.equal(dragged(1, -190, 4), 2);
    assert.equal(dragged(0, 400, 4), -0.25);
    assert.equal(dragged(4, -400, 4), 4.25);
  });

  it('goes to the next one from the body, however far or fast it went', () => {
    assert.equal(letGo(1, -30, 0, 4, 'body'), 1);
    assert.equal(letGo(1, -60, 0, 4, 'body'), 2);
    assert.equal(letGo(1, 60, 0, 4, 'body'), 0);
    assert.equal(letGo(1, -20, -900, 4, 'body'), 2);
    assert.equal(letGo(1, -300, -4000, 4, 'body'), 2);
    // One that's on its way back meant to stay.
    assert.equal(letGo(1, -90, 500, 4, 'body'), 1);
  });

  it('goes as many on as it went along the names', () => {
    assert.equal(letGo(0, -45, 0, 9, 'names'), 1);
    assert.equal(letGo(0, -400, 0, 9, 'names'), 2);
    assert.equal(letGo(5, 200, 2000, 9, 'names'), 2);
  });

  it('stays among them', () => {
    assert.equal(letGo(0, 200, 0, 4, 'body'), 0);
    assert.equal(letGo(4, -200, 0, 4, 'body'), 4);
    assert.equal(letGo(3, -2000, -3000, 4, 'names'), 4);
    assert.equal(letGo(0, -2000, 0, 0, 'names'), 0);
  });
});
