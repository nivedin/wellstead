/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clockOf, lettersOf, totalOf } from './letters';

/** The system's bold as wide as it's set here, closer than it comes, at size 1. */
const set: Record<string, number> = { Push: 2.093, Pull: 1.478, Leg: 1.534, Rest: 1.861, Day: 1.632, Upper: 2.563, Body: 2.147, Strength: 3.598, '7,840 kg': 3.733 };
const SPACE = 0.2;
const wide = (text: string) => set[text] ?? text.split(' ').reduce((sum, word) => sum + (set[word] ?? word.length * 0.5) + SPACE, -SPACE);
const widths = Object.fromEntries([...'0123456789:'].map((c) => [c, c === ':' ? 0.3 : c === '1' ? 0.46 : 0.635]));

const lines = (name: string) => lettersOf(name, 350, wide).lines.map((l) => l.text);

describe('lettersOf', () => {
  it('sets a day of the plan as the approved page does: a word a line, as large as each other', () => {
    for (const name of ['Push Day', 'Pull Day', 'Leg Day', 'Rest Day', 'Upper Body']) {
      const { size } = lettersOf(name, 350, wide);
      assert.deepEqual(lines(name), name.split(' '));
      assert.equal(size, 128, name);
    }
    assert.deepEqual(lines('Upper Body Strength'), ['Upper', 'Body', 'Strength']);
    assert.equal(lettersOf('Upper Body Strength', 350, wide).size, 88);
  });

  it('has the last line stand on the foot, and each other a step over it', () => {
    const { size, lines: [one, two, three] } = lettersOf('Upper Body Strength', 350, wide);
    assert.equal(three.over, 0);
    assert.ok(Math.abs(two.over - 0.8 * size) < 1e-9 && Math.abs(one.over - 1.6 * size) < 1e-9);
  });

  it('gives a script that fills its line more room between them', () => {
    const step = (name: string) => lettersOf(name, 350, wide).lines[0].over / lettersOf(name, 350, wide).size;
    assert.ok(step('胸と肩の日 重い日') > 1 && step('سينه وشانه پشت') > 1 && step('Heavy 🦵 Day') > 1);
    assert.ok(step('Día Pequeño') < 0.81 && step('Тяжёлый день') < 0.81 && step('Chest – “Heavy”') < 0.81);
  });

  it('has one short word fill the page', () => assert.equal(lettersOf('Legs', 350, wide).size, 150));

  it('never goes past the sides, however long a name or a word is', () => {
    for (const name of ['Ganzkörpertrainingsprogramm', 'Chest and Triceps with some extra shoulder work', 'word '.repeat(40), 'A', 'Ш'.repeat(80)]) {
      const { size, lines } = lettersOf(name, 350, wide);
      assert.ok(lines.length <= 4 && size >= 30, name);
      for (const { text } of lines) assert.ok(wide(text) * size <= 350.01, text);
    }
  });

  it('cuts a name no one could read, and survives an empty one', () => {
    assert.ok(lines('word '.repeat(40)).at(-1)!.endsWith('…'));
    assert.ok(Number.isFinite(lettersOf('  ', 350, wide).size));
  });

  it('grows and shrinks with the stage', () => assert.equal(lettersOf('Push Day', 390, wide, 1.1).size, 128 * 1.1));
});

describe('totalOf', () => {
  it('keeps the unit beside the figures', () => {
    const { size, lines } = totalOf('7,840 kg', 350, wide);
    assert.deepEqual(lines, [{ text: '7,840 kg', over: 0 }]);
    assert.ok(Math.abs(size - 350 / 3.733) < 0.01);
  });
});

describe('clockOf', () => {
  const at = (text: string) => clockOf(text, 350, widths);

  it('keeps each digit in its place while it counts', () => {
    assert.equal(at('31:42').size, at('31:48').size);
    assert.deepEqual(at('31:42').figures.map((f) => f.x), at('31:48').figures.map((f) => f.x));
    assert.deepEqual(at('31:59').figures.slice(2).map((f) => f.x), at('32:00').figures.slice(2).map((f) => f.x));
  });

  it('starts at the edge, whichever digit comes first', () => {
    for (const text of ['0:07', '1:07', '31:42', '1:31:42']) assert.ok(Math.abs(at(text).figures[0].x) < 1e-9, text);
  });

  it('is as large as the approved one, and fits hours in the same room', () => {
    assert.equal(at('31:54').size, 128);
    for (const text of ['0:07', '59:59', '1:31:42', '10:00:00', '100:00:00']) {
      const { size, figures } = at(text);
      const last = figures.at(-1)!;
      assert.ok(last.x + widths[last.char] * size <= 350.01 + 0.1 * size, text);
    }
  });
});
