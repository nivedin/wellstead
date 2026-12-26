import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLOCK, covers, frameOf, HEADS, LINE, outOfSight, roomFor, roomOver, ROW, standAt } from './place';

const drawn = frameOf({ width: 390, height: 844, top: 47, bottom: 34 });
const small = frameOf({ width: 375, height: 667, top: 20, bottom: 0 });
const tiny = frameOf({ width: 320, height: 569, top: 24, bottom: 0 });
const nothing = { keys: false, clock: false, line: false };

test('the page it was drawn for has everything where it was drawn', () => {
  assert.deepEqual(drawn, {
    width: 390, height: 844, k: 1, head: 48, strip: 101, marks: 155, list: 164, go: 740, key: 52, pad: 222,
  });
  assert.equal(frameOf({ width: 800, height: 1280, top: 24, bottom: 0 }).k, 1.25);
});

test('what is over the button covers the table, and nothing leaves it whole', () => {
  assert.equal(covers(drawn, nothing), 0);
  assert.equal(covers(drawn, { ...nothing, line: true }), LINE);
  assert.equal(covers(drawn, { ...nothing, clock: true }), CLOCK);
  assert.equal(covers(drawn, { ...nothing, clock: true, line: true }), 132);
  // Over the keys there's always room for a line, as there are buttons in it.
  assert.equal(covers(drawn, { ...nothing, keys: true }), 266);
  assert.equal(roomOver(drawn, 0), 528);
  assert.equal(roomFor(drawn, false), 396);
  assert.equal(roomFor(drawn, true), 262);
});

test('the row that is typed in shows with the one before it, and on a short screen the keys give way to it', () => {
  assert.equal(small.key, 52);
  assert.ok(tiny.key >= 44 && tiny.key < 52, `${tiny.key}`);
  for (const frame of [drawn, small]) assert.ok(roomFor(frame, true) >= 2 * ROW, `${roomFor(frame, true)}`);
  // The smallest there are have room for the row alone.
  assert.ok(roomFor(tiny, true) >= ROW + 4, `${roomFor(tiny, true)}`);
});

/** An exercise that starts at `top` with this many sets: 130 of name and headings, and 52 after the sets. */
const exercise = (top: number, sets: number) => {
  const row = (i: number) => top + 130 + i * ROW;
  const lines = [top, row(0) - HEADS, ...Array.from({ length: sets }, (_, i) => row(i))];
  return { lines, set: (i: number) => ({ row: row(i), end: row(sets), top }) };
};

test('the table stays where it is while the set in hand is in sight', () => {
  assert.equal(standAt(396, 0, { row: 300, end: 392, top: 34 }, 'next', []), 0);
  assert.equal(standAt(396, 120, { row: 300, end: 480, top: 34 }, 'set', []), 120);
  // The last of its sets is out of sight, but it's this one that's being done.
  assert.equal(standAt(396, 0, { row: 300, end: 600, top: 34 }, 'set', []), 0);
});

test('an exercise that comes up is brought whole, from its name', () => {
  assert.equal(standAt(396, 0, { row: 350, end: 570, top: 220 }, 'next', []), 220);
  assert.equal(standAt(396, 500, { row: 350, end: 480, top: 220 }, 'next', []), 220);
  assert.equal(standAt(396, 0, { row: 480, end: 570, top: 220 }, 'set', []), 220);
});

test('a set too far under its name for both to fit is in sight, with no line cut in half over it', () => {
  const { lines, set } = exercise(420, 12);
  for (const room of [262, 396]) {
    for (let i = 0; i < 12; i++) {
      const place = set(i);
      const y = standAt(room, 0, place, 'set', lines);
      assert.ok(lines.includes(y), `set ${i} in ${room}`);
      assert.ok(y <= place.row && place.row + ROW + 4 <= y + room, `set ${i} in ${room}`);
      // It goes no further than to the next line.
      assert.ok(y === place.top || y - (place.row + ROW + 4 - room) < 130, `set ${i} in ${room}`);
    }
  }
});

test('a superset goes round with the name of whose turn it is, and the table moving no more than that takes', () => {
  const [first, second] = [exercise(30, 3), exercise(344, 3)];
  const lines = [...first.lines, ...second.lines];
  let y = 0;
  const turns = [0, 1, 2].flatMap((i) => [first.set(i), second.set(i)]);
  const steps = turns.map((place) => (y = standAt(396, y, place, 'turn', lines)));
  // From the first's headings, its second set and its third.
  assert.deepEqual(steps, [0, 134, 30, 204, 30, 248]);
});

test('a row is out of sight once it is scrolled past, or not come to, and a little more brings it back', () => {
  assert.equal(outOfSight(0, 500, 200, false), false);
  assert.equal(outOfSight(215, 500, 200, false), false);
  assert.equal(outOfSight(235, 500, 200, false), true);
  assert.equal(outOfSight(215, 500, 200, true), true);
  assert.equal(outOfSight(205, 500, 200, true), false);
  assert.equal(outOfSight(0, 500, 492, false), true);
});
