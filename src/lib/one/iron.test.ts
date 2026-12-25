/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { loaded, pictured, plateOf, reload, SHOULDER, slideAt, slideTime, type Slide } from './iron';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
/** Weights with where each is `t` ms in: "25@0" on the bar, "5@0.3" away. */
const at = (slides: Slide[], t: number) => slides.map((s) => `${s.weight}@${Number(slideAt(s, t).off.toFixed(3))}${s.leaving ? '↗' : ''}`);

describe('loaded', () => {
  it('stands the plates against each other from the shoulder', () => {
    const [big, small] = loaded([25, 5], 'kg');
    near(big.at, 0);
    near(small.at, 0.0628);
  });

  it('holds no more than the sleeve does', () => {
    assert.equal(loaded(Array(12).fill(25), 'kg').length, 6);
    assert.equal(loaded([45, 10], 'lb').length, 2);
  });
});

describe('pictured', () => {
  it('has the small plates outside a large one', () => {
    near(pictured(plateOf(25, 'kg')!, 'kg'), SHOULDER + 0.062);
    near(pictured(plateOf(5, 'kg')!, 'kg'), SHOULDER + 0.0628 + 0.027);
    near(pictured(plateOf(25, 'lb')!, 'lb'), SHOULDER + 0.0628 + 0.04);
  });
});

describe('reload', () => {
  it('leaves what stays and slides the rest on, one after another', () => {
    const change = reload(loaded([25, 5], 'kg'), 0, [25, 5, 2.5, 1.25], 'kg');
    assert.deepEqual(at(change, 0), ['25@0', '5@0', '2.5@0.3', '1.25@0.3']);
    assert.deepEqual(at(change, slideTime(change)), ['25@0', '5@0', '2.5@0', '1.25@0']);
    assert.equal(slideTime(change), 380);
  });

  it('takes off what is in the way first', () => {
    const change = reload(loaded([25, 5, 1.25], 'kg'), 0, [25, 10], 'kg');
    assert.deepEqual(at(change, 0), ['25@0', '10@0.3', '5@0↗', '1.25@0↗']);
    assert.deepEqual(at(change, 1000), ['25@0', '10@0', '5@0.3↗', '1.25@0.3↗']);
    assert.equal(slideAt(change[2], 1000).alpha, 0);
  });

  it('goes on from where a plate was caught', () => {
    const first = reload(loaded([25], 'kg'), 0, [25, 5], 'kg');
    const caught = slideAt(first[1], 60);
    assert.ok(caught.off > 0 && caught.off < 0.3);
    const second = reload(first, 60, [25], 'kg');
    near(slideAt(second[1], 0).off, caught.off);
    near(slideAt(second[1], 0).alpha, caught.alpha);
    assert.equal(second[1].leaving, true);
    // Kept, it arrives when it would have, from where it is.
    const kept = reload(first, 60, [25, 5, 2.5], 'kg');
    near(slideAt(kept[1], 0).off, caught.off);
    near(slideAt(kept[1], 240).off, 0);
  });

  it('drops what has gone', () => {
    const first = reload(loaded([25, 5], 'kg'), 0, [25], 'kg');
    assert.equal(reload(first, 1000, [25, 2.5], 'kg').length, 2);
  });
});
