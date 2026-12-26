/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clockOn, written } from './name';

/** Half as wide as it's tall, each letter. */
const wide = (text: string) => [...text].length * 0.5;
const widths = Object.fromEntries([...'0123456789:'].map((c) => [c, c === ':' ? 0.28 : 0.6]));

describe('written', () => {
  it('is one line, as large as the room between the plates', () => {
    const { size, middle, lines } = written('Push Day', 'loaded', wide);
    assert.deepEqual(lines.map((l) => l.text), ['Push Day']);
    assert.ok(Math.abs(size - 1026 / 4) < 0.01);
    assert.equal(middle, 743);
    assert.ok(lines[0].foot > 490 && lines[0].foot < 500);
  });

  it('grows no larger than it should for a short name', () => assert.equal(written('A', 'bare', wide).size, 340));

  it('takes two lines, broken where they come out shortest, when one would be small', () => {
    const { size, lines } = written('Upper Body Strength', 'loaded', wide);
    assert.deepEqual(lines.map((l) => l.text), ['Upper Body', 'Strength']);
    assert.equal(size, 165);
    assert.ok(lines[0].foot < lines[1].foot);
  });

  it('takes three for a long one', () => {
    const { lines, size } = written('Chest and Triceps with some extra shoulder work', 'loaded', wide);
    assert.equal(lines.length, 3);
    assert.ok(size > 60 && size <= 112);
    // All of it stands on the sheet, under the page's own top.
    assert.ok(lines[0].foot - size > 100);
  });

  it('makes one long word small rather than break it', () => {
    const { lines, size } = written('Ganzkörpertrainingsprogramm', 'loaded', wide);
    assert.equal(lines.length, 1);
    assert.ok(Math.abs(size * wide(lines[0].text) - 1026) < 0.01);
  });

  it('cuts a name no one could read, and survives an empty one', () => {
    assert.ok(written('word '.repeat(40), 'loaded', wide).lines.at(-1)!.text.endsWith('…'));
    assert.ok(Number.isFinite(written('  ', 'loaded', wide).size));
  });
});

describe('clockOn', () => {
  it('keeps each digit in its place while it counts', () => {
    const [a, b] = [clockOn('31:42', 'loaded', widths), clockOn('31:48', 'loaded', widths)];
    assert.equal(a.size, b.size);
    assert.deepEqual(a.figures.map((f) => f.x), b.figures.map((f) => f.x));
  });

  it('fits an hour between the plates', () => {
    const { size, figures } = clockOn('1:31:42', 'loaded', widths);
    // Its letters are set closer than they're wide, so the last reaches a little past its slot.
    assert.ok(figures[0].x >= 220 && figures.at(-1)!.x + 0.6 * size <= 1267);
  });
});
