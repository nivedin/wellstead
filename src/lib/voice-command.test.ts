/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseSpokenSet } from './voice-command';

const set = (weight: number | null, unit: 'kg' | 'lb' | null, reps: number | null, seconds: number | null = null) => ({
  weight,
  unit,
  reps,
  seconds,
});

describe('parseSpokenSet', () => {
  it('reads weight and reps as recognition writes them', () => {
    assert.deepEqual(parseSpokenSet('Log 80 kg for 8.'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('Log 80 kilos for 8 reps'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('log 185 pounds for 5'), set(185, 'lb', 5));
    assert.deepEqual(parseSpokenSet('Log 80kg x 8'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('Log 80 × 8'), set(80, null, 8));
    assert.deepEqual(parseSpokenSet('Log 80 for 8'), set(80, null, 8));
    assert.deepEqual(parseSpokenSet('Log 22.5 kilos for 12'), set(22.5, 'kg', 12));
  });

  it('reads numbers said as words', () => {
    assert.deepEqual(parseSpokenSet('log eighty kilos for eight'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('log one twenty five for ten'), set(125, null, 10));
    assert.deepEqual(parseSpokenSet('log two oh five pounds for three'), set(205, 'lb', 3));
    assert.deepEqual(parseSpokenSet('log a hundred and five kilos for six'), set(105, 'kg', 6));
    assert.deepEqual(parseSpokenSet('log twenty two and a half kilos for twelve'), set(22.5, 'kg', 12));
    assert.deepEqual(parseSpokenSet('log sixty two point five for eight'), set(62.5, null, 8));
  });

  it('reads reps alone, seconds, and reps said first', () => {
    assert.deepEqual(parseSpokenSet('Log 12 reps'), set(null, null, 12));
    assert.deepEqual(parseSpokenSet('log forty five seconds'), set(null, null, null, 45));
    assert.deepEqual(parseSpokenSet('Log 45s'), set(null, null, null, 45));
    assert.deepEqual(parseSpokenSet('log 8 reps at 80 kilos'), set(80, 'kg', 8));
  });

  it('mends what recognition gets wrong in the same way each time', () => {
    // "for" heard as a 4.
    assert.deepEqual(parseSpokenSet('Log 80 kilos 48.'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('Log 60 410.'), set(60, null, 10));
    assert.deepEqual(parseSpokenSet('Log 125410.'), set(125, null, 10));
    assert.deepEqual(parseSpokenSet('Log 32.548.'), set(32.5, null, 8));
    assert.deepEqual(parseSpokenSet('Log 22 1/2 kilos for 12.'), set(22.5, 'kg', 12));
    // Pounds written as money, and "Log" as "Logged".
    assert.deepEqual(parseSpokenSet('Logged £185 for 6.'), set(185, 'lb', 6));
    // A real 40-something is left alone; a weight nobody lifts is dropped.
    assert.deepEqual(parseSpokenSet('Log 45 kilos for 10'), set(45, 'kg', 10));
    assert.equal(parseSpokenSet('Log 1443.'), null);
  });

  it('takes words heard for "log" only when a set follows', () => {
    assert.deepEqual(parseSpokenSet('Lot 125 for 10.'), set(125, null, 10));
    assert.deepEqual(parseSpokenSet('Yeah, I did. Love 100 kilograms for five.'), set(100, 'kg', 5));
    assert.deepEqual(parseSpokenSet('Lot 45 seconds.'), set(null, null, null, 45));
    assert.equal(parseSpokenSet('that took a long 20 minutes'), null);
    assert.equal(parseSpokenSet('I love 2 of them'), null);
  });

  it('takes what follows the last "log", and nothing without one', () => {
    assert.deepEqual(parseSpokenSet('that was heavy. Log 100 for 3'), set(100, null, 3));
    assert.deepEqual(parseSpokenSet('Log 90 kilos for six reds. 20s for you.'), set(90, 'kg', 6));
    assert.deepEqual(parseSpokenSet('Log 80 for 8. Log 82.5 for 6. Nice.'), set(82.5, null, 6));
    assert.equal(parseSpokenSet('Yeah, I did long 64 times.'), null);
    assert.equal(parseSpokenSet('80 kilos for 8'), null);
    assert.equal(parseSpokenSet('log it'), null);
    assert.equal(parseSpokenSet('catalog 80 for 8'), null);
  });
});
