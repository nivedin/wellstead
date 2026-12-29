/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { APART, BARE, BUTTON, fitSelf, fitStand, fitToday, lettersFoot, NAME, UNDER_NAMES } from './fit';
import { lettersOf } from './letters';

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
      near(fit.x + 390 * fit.k, 375);
    }
  });

  it('never gets lost, however small or wide the screen', () => {
    assert.ok(fitToday(360, 300, 24).fit.k > 0.77);
    const wide = fitToday(840, 1100, 24);
    assert.equal(wide.fit.k, 1.25);
    near(wide.fit.x, 840 - 487.5);
  });
});

describe('lettersFoot', () => {
  it('is where the approved page has it, and higher over larger text', () => {
    const fit = fitToday(390, 761, 47);
    near(lettersFoot(fit, 2, 1), 498);
    near(lettersFoot(fit, 2, 1), lettersFoot(fit, 2, 1.3) + 14.4);
    assert.ok(lettersFoot(fit, 0, 1) > lettersFoot(fit, 1, 1));
  });

  it('leaves the greeting clear whatever the name, on the smallest phone with the largest text', () => {
    const [width, top] = [320, 24];
    const fit = fitToday(width, 400, top);
    for (const name of ['Push Day', 'Upper Body Strength', 'Chest and Triceps with Shoulders', 'A', '胸 肩 三頭筋 背中']) {
      const { size, lines } = lettersOf(name, width - 40, (text) => [...text].length * 0.55, fit.fit.k);
      assert.ok(lettersFoot(fit, 2, 1.3) - lines[0].over - size > top + 71, name);
    }
  });
});

describe('fitStand', () => {
  /** Where the buttons start and Start Empty Workout ends. */
  const ends = ({ names, over, under }: ReturnType<typeof fitStand>, text = 1) => {
    const buttons = names + NAME + UNDER_NAMES + 48 * text + over;
    return { buttons, foot: buttons + BUTTON + under + BARE };
  };

  it('is the approved page on the phone it was drawn for, with a little more room at its foot', () => {
    const fit = fitStand(390, 761, 47, 1, 844);
    near(fit.names, 489);
    assert.deepEqual([fit.over, fit.under], [22, 16]);
    near(ends(fit).foot, 761 - 14);
    near(fit.body.left * 2 + fit.body.width, 390);
    assert.equal(fit.body.top, 84);
    near(fit.body.width / fit.body.height, 240 / 470);
  });

  it('has everything in view on a short phone, and with large text', () => {
    assert.ok(ends(fitStand(375, 618, 20, 1, 667)).foot <= 618 - 13);
    assert.ok(ends(fitStand(390, 761, 47, 1.3, 844), 1.3).foot <= 761 - 13);
    assert.ok(ends(fitStand(360, 563, 36, 1, 563)).foot <= 563 - 13);
    assert.ok(ends(fitStand(375, 584, 20, 1, 667)).foot <= 584 - 13);
    // The smallest there is can still be started from.
    assert.ok(ends(fitStand(360, 480, 24, 1, 480)).buttons + BUTTON < 480);
  });

  it('keeps the head clear of the folders, which end 83 under the status bar', () => {
    for (const [width, room, top] of [[390, 761, 47], [375, 618, 20], [360, 563, 36], [428, 843, 47]]) {
      const { body } = fitStand(width, room, top, 1, room);
      assert.ok(body.top + (61 * body.width) / 240 >= top + 91.9, `${width} by ${room}`);
    }
  });

  it('fills a large phone, and spreads what room it has left', () => {
    const fit = fitStand(428, 843, 47, 1, 926);
    near(fit.body.width / 240, 428 / 390);
    assert.ok(fit.over > 22 && fit.under > 16);
    assert.ok(ends(fit).foot < 843 - 25);
  });

  it('keeps what comes next out of view', () => {
    for (const [width, room, top, page] of [[390, 761, 47, 844], [428, 843, 47, 926], [375, 618, 20, 667], [412, 760, 36, 760]])
      assert.ok(fitStand(width, room, top, 1, page).height + APART > page);
  });

  it('never gets lost, however small or wide the screen', () => {
    assert.ok(fitStand(360, 300, 24, 1, 300).body.height > 230);
    near(fitStand(840, 1100, 24, 1, 1100).body.width, 300);
  });
});

describe('fitSelf', () => {
  it('is the approved page on the phone it was drawn for', () => {
    const { k, side, count, digits, low, stands, said, feet, height } = fitSelf(390, 761, 47, 844);
    assert.deepEqual([k, side, count, digits, low, said, feet], [1, 0, 197, 98.7, false, 224, 700]);
    assert.deepEqual(stands, { left: 60, top: 118, width: 270, height: 560 });
    assert.ok(height + APART > 844);
  });

  it('has all of it in view on a short phone, and fills a large one', () => {
    const short = fitSelf(375, 618, 20, 667);
    assert.ok(short.feet + 48 <= 618 - 9, `${short.feet}`);
    near(short.stands.left * 2 + short.stands.width, 375);
    const large = fitSelf(428, 843, 47, 926);
    near(large.k * 390, 428);
    assert.ok(large.feet + 48 < 843);
  });

  it('keeps the count clear of the name over it on a short phone', () => {
    const { count, digits, low } = fitSelf(375, 618 - 84, 20, 667);
    assert.ok(count - digits >= 20 + 39.9);
    assert.ok(low);
    assert.ok(!fitSelf(375, 618, 20, 667).low && !fitSelf(390, 761 - 84, 47, 844).low);
  });

  it('gives way to the bar of a workout in progress', () => {
    const { k, feet } = fitSelf(390, 761 - 84, 47, 844);
    assert.ok(k > 0.85 && k < 0.9);
    // The bar starts 68 over the tab bar.
    assert.ok(feet + 48 < 761 - 68);
    for (const [width, room, top] of [[375, 618, 20], [375, 584, 20], [375, 590, 36], [360, 563, 36]])
      assert.ok(fitSelf(width, room - 84, top, room).feet + 46 < room - 67, `${width} by ${room}`);
  });

  it('keeps the muscles by the body on a wide screen', () => {
    const { side, stands } = fitSelf(840, 1100, 24, 1100);
    assert.ok(stands.left - side < 80);
    // And all of it's in view on one that's nearly square.
    assert.ok(fitSelf(701, 760, 36, 760).feet + 48 <= 760 - 9);
  });
});
