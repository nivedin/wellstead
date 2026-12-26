/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clockFigures, extentOf, parts, place, seatsOf, spread, type Widths } from './figures';

// About the system font's bold figures.
const widths: Widths = { '.': 0.3, ',': 0.3, ':': 0.3, '+': 0.65, '−': 0.65 };
for (const d of '0123456789') widths[d] = d === '1' ? 0.47 : 0.64;

const right = (figures: string, roomy = false) => {
  const all = spread(figures, place(figures, roomy, 220, widths), widths);
  const last = all.at(-1)!;
  return last.x + widths[last.char] * last.size;
};

describe('parts', () => {
  it('splits at the point', () => {
    assert.deepEqual(parts('82.5'), ['82', '.5']);
    assert.deepEqual(parts('100'), ['100', '']);
    assert.deepEqual(parts('82.'), ['82', '.']);
  });
});

describe('place', () => {
  it('fits every number between the edges, the largest at its most', () => {
    assert.equal(place('80', false, 220, widths).size, 220);
    for (const figures of ['5', '80', '100', '182.5', '1000', '−20', '+22.5', '6,240', '137.75']) {
      const at = place(figures, false, 220, widths);
      assert.ok(at.x >= 15 && right(figures) <= 377, `${figures}: ${at.x} to ${right(figures)}`);
    }
  });

  it('keeps two digits where they are while the weight changes', () => {
    const [a, b] = [place('80', true, 220, widths), place('82.5', true, 220, widths)];
    assert.equal(a.x, b.x);
    assert.equal(a.size, b.size);
  });
});

describe('seatsOf', () => {
  const middles = (figures: string, to: string) => {
    const seats = seatsOf(figures, to);
    return spread(figures, place(seats, false, 178, widths), widths, seats).map((f) => f.x + (widths[f.char] * f.size) / 2);
  };

  it('holds each figure in its place while a number counts to another', () => {
    for (const [a, b] of [['100', '111'], ['117', '145'], ['51', '94']]) {
      const [was, is] = [middles(a, '145'), middles(b, '145')];
      was.forEach((x, i) => assert.ok(Math.abs(x - is[i]) < 1e-9, `${a} and ${b}`));
    }
  });

  it('is the number itself once it gets there, and makes room for one that is falling', () => {
    assert.equal(seatsOf('145', '145'), '145');
    assert.equal(seatsOf('9', '145'), '5');
    assert.equal(seatsOf('139', '85'), '085');
    assert.equal(seatsOf('0', ''), '0');
  });
});

describe('extentOf', () => {
  it('runs from the first figure to the last, and says where a point is', () => {
    for (const roomy of [false, true]) {
      const drawn = spread('102.5', place('102.5', roomy, 196, widths), widths);
      const { left, right, point } = extentOf('102.5', roomy, 196, widths);
      assert.equal(left, drawn[0].x);
      assert.equal(right, drawn[4].x + widths['5'] * drawn[4].size);
      assert.equal(point?.left, drawn[3].x);
      assert.ok(point!.right < drawn[4].x + widths['5'] * drawn[4].size);
    }
    assert.equal(extentOf('100', true, 196, widths).point, null);
  });
});

describe('clockFigures', () => {
  it('holds each digit in its place while it counts', () => {
    const at = (text: string) => clockFigures(text, 172, widths).map((f) => f.x + (widths[f.char] * f.size) / 2);
    const [a, b] = [at('1:24'), at('1:11')];
    a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-9));
    assert.ok(Math.abs((a[0] + a[3]) / 2 + 0 - 195) < 60);
  });

  it('shrinks for a longer time', () => {
    assert.equal(clockFigures('1:24', 120, widths)[0].size, 120);
    assert.ok(clockFigures('1:02:05', 172, widths)[0].size < 100);
  });
});
