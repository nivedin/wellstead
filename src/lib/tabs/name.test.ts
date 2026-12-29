/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { written } from './name';

/** Half as wide as it's tall, each letter. */
const wide = (text: string) => [...text].length * 0.5;

describe('written', () => {
  it('is one line, as large as the room between the ends', () => {
    const { size, middle, lines } = written('Push Day', wide);
    assert.deepEqual(lines.map((l) => l.text), ['Push Day']);
    assert.ok(Math.abs(size - 1190 / 4) < 0.01);
    assert.equal(middle, 695);
    assert.ok(lines[0].foot > 490 && lines[0].foot < 500);
  });

  it('grows no larger than it should for a short name', () => assert.equal(written('A', wide).size, 340));

  it('takes two lines, broken where they come out shortest, when one would be small', () => {
    const { size, lines } = written('Upper Body Strength', wide);
    assert.deepEqual(lines.map((l) => l.text), ['Upper Body', 'Strength']);
    assert.equal(size, 165);
    assert.ok(lines[0].foot < lines[1].foot);
  });

  it('takes three for a long one', () => {
    const { lines, size } = written('Chest and Triceps with some extra shoulder work', wide);
    assert.equal(lines.length, 3);
    assert.ok(size > 60 && size <= 112);
    // All of it stands on the sheet, under the page's own top.
    assert.ok(lines[0].foot - size > 100);
  });

  it('makes one long word small rather than break it', () => {
    const { lines, size } = written('Ganzkörpertrainingsprogramm', wide);
    assert.equal(lines.length, 1);
    assert.ok(Math.abs(size * wide(lines[0].text) - 1190) < 0.01);
  });

  it('cuts a name no one could read, and survives an empty one', () => {
    assert.ok(written('word '.repeat(40), wide).lines.at(-1)!.text.endsWith('…'));
    assert.ok(Number.isFinite(written('  ', wide).size));
  });
});
