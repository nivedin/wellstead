import assert from 'node:assert/strict';
import { test } from 'node:test';

import { goneTo, leftOf, lightOf, lineOf, nearestOf, restOf, wordAt } from './words';

// Rest, and the six there are in a gym, about as wide as they're drawn.
const line = lineOf([85, 178, 214, 216, 176, 166, 158]);

test('a line that goes round has its words one after another, and never two in one place', () => {
  assert.equal(line.round, 85 + 178 + 214 + 216 + 176 + 166 + 158 + 7 * 18);
  for (let gone = -3000; gone < 3000; gone += 7) {
    const lefts = line.starts.map((_, i) => leftOf(i, gone, line));
    const order = lefts.map((_, i) => i).sort((a, b) => lefts[a] - lefts[b]);
    order.slice(1).forEach((i, n) => assert.ok(Math.abs(lefts[i] - lefts[order[n]] - line.wide[order[n]] - 18) < 1e-6, `${gone}: ${lefts}`));
    // It's off the screen on one side before it comes in again from the other, on the widest column there is.
    for (const [i, left] of lefts.entries()) assert.ok(left >= -line.past && left + line.round > 560 && left + line.wide[i] > -line.past, `${gone}: ${left}`);
  }
});

test('without equipment there are fewer, and they still go round out of sight', () => {
  const short = lineOf([85, 178, 214, 216]);
  // A column is at most 472 wide between its margins, and 24 more to its edge.
  assert.ok(short.round - short.past > 472 + 24, `${short.round - short.past}`);
});

test('it goes to a word the short way round, and rests with it at the margin', () => {
  for (let gone = -2500; gone < 2500; gone += 31)
    for (let i = 0; i < 7; i++) {
      const to = goneTo(i, gone, line);
      assert.ok(Math.abs(to - gone) <= line.round / 2 + 1e-6);
      assert.ok(Math.abs(leftOf(i, to, line)) < 1e-6, `${i} from ${gone}: ${leftOf(i, to, line)}`);
      assert.equal(nearestOf(to, line), i);
      assert.equal(lightOf(i, to, line), 1);
    }
  // From the last on to the first, and back.
  assert.ok(goneTo(0, line.starts[6], line) > line.starts[6]);
  assert.ok(goneTo(6, 0, line) < 0);
});

test('a flick is one word on, and it’s more only when the finger goes on', () => {
  // How many words on it rests, from the word `at` and with the finger having gone so far, at a speed.
  const on = (at: number, by: number, speed: number, own = line) => {
    const from = own.starts[at];
    const all = own.starts.length;
    const to = restOf(at, from, from + by, speed, own);
    const is = nearestOf(to, own);
    assert.ok(Math.abs(leftOf(is, to, own)) < 1e-6, `${at}: ${by} at ${speed} is between two`);
    if (is !== at) assert.equal(Math.sign(to - from), Math.sign(by), `${at}: ${by} at ${speed} turns round`);
    const places = (is - at + all) % all;
    return places > all / 2 ? places - all : places;
  };
  // All there are, without equipment, and that on the only day.
  for (const own of [line, lineOf([85, 178, 214, 216]), lineOf([178, 214, 216])])
    for (let at = 0; at < own.starts.length; at++) {
      for (const [by, speed] of [[20, 400], [60, 0], [70, 600], [110, 900], [60, 1200]]) {
        assert.equal(on(at, by, speed, own), 1, `${at}: ${by} at ${speed}`);
        assert.equal(on(at, -by, -speed, own), -1, `${at}: -${by} at -${speed}`);
      }
      // Hardly moved, or on its way back: it stays.
      assert.equal(on(at, 25, 100, own), 0);
      assert.equal(on(at, 70, -600, own), 0);
    }
  // Taken past the next one, and let go of there.
  assert.equal(on(4, 176 + 18 + 150, 0), 2);
  assert.equal(on(4, -(216 + 18 + 200), -300), -2);
  // Caught on its way to a word: a flick on is to the one after that, and a flick back to the one before.
  const caught = line.starts[5] - 40;
  assert.equal(nearestOf(restOf(5, caught, caught + 30, 500, line), line), 6);
  assert.equal(nearestOf(restOf(5, caught, caught - 60, -900, line), line), 4);
});

test('a finger touches the word that’s there', () => {
  assert.equal(wordAt(40, 0, line), 0);
  assert.equal(wordAt(85 + 18 + 10, 0, line), 1);
  assert.equal(wordAt(300, line.starts[6], line), 1);
  assert.equal(wordAt(-20, line.starts[3], line), 2);
});

test('only the one at the margin has all its light, and one that’s gone by has none', () => {
  for (const [i, at] of line.starts.entries())
    assert.deepEqual([0, 1, 2, 3, 6].map((on) => Math.round(100 * lightOf((i + on) % 7, at, line))), [100, 42, 42, 42, 0], `${i}`);
  const at = line.starts[2];
  const between = [1, 2].map((i) => lightOf(i, at - 100, line));
  assert.ok(between[0] > 0 && between[0] < 1 && between[1] > 0.42 && between[1] < 1, `${between}`);
});
