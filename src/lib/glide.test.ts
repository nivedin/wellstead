import assert from 'node:assert/strict';
import { test } from 'node:test';

import { along, beside, crossed, glided, sized } from './glide';

test('something glides all the way, quick at first, and never past', () => {
  assert.equal(glided(-10, 0.5), 0);
  assert.equal(glided(0, 0.5), 0);
  assert.equal(glided(700, 0.5), 1);
  assert.equal(glided(5000, 0.5), 1);
  let before = 0;
  for (let ms = 10; ms <= 700; ms += 10) {
    const at = glided(ms, 0.5);
    assert.ok(at > before && at <= 1, `${ms}: ${at}`);
    before = at;
  }
  assert.ok(glided(250, 0.5) > 0.8);
});

test('halfway between two sizes is as much larger than one as smaller than the other', () => {
  assert.equal(sized(20, 80, 0.5), 40);
  assert.equal(sized(20, 80, 0), 20);
  assert.equal(sized(20, 80, 1), 80);
});

test('it sets off to where it is thought to be going, and ends where it is known to', () => {
  assert.equal(along(0, 0.5, 100, 500, null, -1), 100);
  assert.equal(along(700, 0.5, 100, 500, null, -1), 500);
  // Known on the way: nothing jumps, and it ends there.
  const before = along(300, 0.5, 100, 500, null, -1);
  assert.equal(along(300, 0.5, 100, 500, 520, 300), before);
  assert.equal(along(1000, 0.5, 100, 500, 520, 300), 520);
  // With no thought of where, it waits.
  assert.equal(along(300, 0.5, 100, null, null, -1), 100);
  assert.equal(along(300, 0.5, 100, null, 520, 300), 100);
  assert.equal(along(1000, 0.5, 100, null, 520, 300), 520);
});

test('a line goes aside before it goes up, and comes down before it comes in', () => {
  assert.deepEqual(beside(0, true), { aside: 0, up: 0 });
  assert.deepEqual(beside(1000, true), { aside: 1, up: 1 });
  const joining = beside(200, true);
  assert.ok(joining.aside > 0.85 && joining.up === 0);
  assert.deepEqual(beside(0, false), { aside: 1, up: 1 });
  assert.deepEqual(beside(1000, false), { aside: 0, up: 0 });
  const leaving = beside(160, false);
  assert.ok(leaving.aside === 1 && leaving.up < 0.2);
});

test('one of the two pictures is always all there', () => {
  for (const grows of [true, false]) {
    assert.deepEqual(crossed(0, grows), { was: 1, is: 0 });
    assert.deepEqual(crossed(1, grows), { was: 0, is: 1 });
    for (let share = 0; share <= 1; share += 0.02) {
      const { was, is } = crossed(share, grows);
      assert.ok(1 - (1 - was) * (1 - is) > 0.8, `${share}`);
    }
  }
});
