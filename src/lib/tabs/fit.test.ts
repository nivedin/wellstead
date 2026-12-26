/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BARE, fitLine, fitSelf, fitToday } from './fit';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.6, `${a} isn't ${b}`);

describe('fitToday', () => {
  it('is the approved page on the phone it was drawn for', () => {
    const { fit, foot, buttons, height } = fitToday(390, 761, 47);
    assert.equal(fit.k, 1);
    near(fit.y, 0);
    near(foot, 588);
    near(buttons, 600);
    near(height, 676);
  });

  it('fills a larger phone from side to side', () => {
    const { fit, buttons } = fitToday(428, 843, 47);
    near(fit.k * 390, 428);
    near(fit.x, 0);
    assert.ok(buttons + 64 < 843);
  });

  it('gives way on a short one, so Start is in view', () => {
    // Over a tab bar at the foot, and over one that floats.
    for (const room of [618, 584]) {
      const { fit, buttons } = fitToday(375, room, 20);
      assert.ok(fit.k < 375 / 390);
      assert.ok(buttons + 64 <= room - 9);
      near(fit.x * 2 + 390 * fit.k, 375);
    }
  });

  it('never gets lost, however small or wide the screen', () => {
    assert.ok(fitToday(360, 300, 24).fit.k > 0.77);
    const wide = fitToday(840, 1100, 24);
    assert.equal(wide.fit.k, 1.25);
    near(wide.fit.x, (840 - 487.5) / 2);
  });
});

describe('fitLine', () => {
  it('is the approved page on the phone it was drawn for', () => {
    const { fit, names, foot, buttons, empty, height } = fitLine(390, 761, 47);
    assert.deepEqual([fit.k, fit.x, fit.y], [1, 0, 0]);
    assert.deepEqual([names, foot, buttons, empty, height], [482, 588, 600, 670, 744]);
  });

  it('has both buttons in view on a short phone, and fills a large one', () => {
    const short = fitLine(375, 618, 20);
    assert.ok(short.empty + BARE <= 618 - 9, `${short.empty}`);
    const large = fitLine(428, 843, 47);
    near(large.fit.k * 390, 428);
    assert.ok(large.empty + BARE < 843);
  });
});

describe('fitSelf', () => {
  it('is the approved page on the phone it was drawn for', () => {
    const { k, side, count, stands, said, totals, height } = fitSelf(390, 761, 47);
    assert.deepEqual([k, side, count, said, totals, height], [1, 0, 205, 220, 680, 740]);
    assert.deepEqual(stands, { left: 60, top: 128, width: 270, height: 560 });
  });

  it('has the totals in view on a short phone, and fills a large one', () => {
    const short = fitSelf(375, 618, 20);
    assert.ok(short.totals + 48 <= 618 - 9, `${short.totals}`);
    near(short.stands.left * 2 + short.stands.width, 375);
    const large = fitSelf(428, 843, 47);
    near(large.k * 390, 428);
    assert.ok(large.totals + 48 < 843);
  });

  it('keeps the muscles by the body on a wide screen', () => {
    const { side, stands } = fitSelf(840, 1100, 24);
    assert.ok(stands.left - side < 80);
  });
});
