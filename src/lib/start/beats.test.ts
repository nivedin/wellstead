import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BEAT, BEATS, flareAt, LEAVES } from './beats';

test('the muscles flare at each beat, more each time, and settle brighter than before it', () => {
  assert.equal(flareAt(0), 0);
  const peak = (n: number) => Math.max(...Array.from({ length: 40 }, (_, i) => flareAt(n * BEAT + i * 10)));
  const settled = (n: number) => flareAt((n + 1) * BEAT - 1);
  for (let n = 0; n < BEATS; n++) {
    assert.ok(peak(n) > settled(n) + 0.1, `${n}: ${peak(n)} over ${settled(n)}`);
    assert.ok(Math.abs(settled(n) - (0.35 + 0.2 * n)) < 0.01);
    if (n > 0) assert.ok(peak(n) > peak(n - 1));
  }
});

test('nothing jumps from one beat to the next, and it all goes in the end', () => {
  for (let ms = 1; ms < BEATS * BEAT + LEAVES; ms++) assert.ok(Math.abs(flareAt(ms) - flareAt(ms - 1)) < 0.03, `${ms}`);
  assert.ok(flareAt(BEATS * BEAT + LEAVES) < 0.02);
});
