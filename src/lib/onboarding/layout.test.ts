import assert from 'node:assert/strict';
import { test } from 'node:test';

import { answersOf, colorsOf, dailyOf, dayOf, GO, heldOf, keysTop, listOf, nameOf, pageOf, pairTop, plusOf, spotOf, tellsOf, todayOf, turnsOf, welcomeOf, yoursOf, type Page } from './layout';
import { LOGO, wheels, type Place } from './pieces';
import { steps } from './steps';

const drawn = { width: 402, height: 874, insets: { top: 62, bottom: 34 }, bar: 83, keyboard: 336 };
const screens = [
  drawn,
  { width: 320, height: 568, insets: { top: 20, bottom: 0 }, bar: 49, keyboard: 253 },
  { width: 320, height: 693, insets: { top: 47, bottom: 34 }, bar: 83, keyboard: 291 },
  { width: 375, height: 667, insets: { top: 20, bottom: 0 }, bar: 49, keyboard: 260 },
  { width: 375, height: 812, insets: { top: 50, bottom: 34 }, bar: 83, keyboard: 336 },
  { width: 390, height: 844, insets: { top: 47, bottom: 34 }, bar: 83, keyboard: 336 },
  { width: 428, height: 926, insets: { top: 47, bottom: 34 }, bar: 83, keyboard: 346 },
  { width: 440, height: 956, insets: { top: 62, bottom: 34 }, bar: 83, keyboard: 345 },
  { width: 360, height: 640, insets: { top: 24, bottom: 48 }, bar: 100, keyboard: 300 },
  { width: 360, height: 800, insets: { top: 30, bottom: 24 }, bar: 76, keyboard: 310 },
  { width: 412, height: 915, insets: { top: 40, bottom: 24 }, bar: 76, keyboard: 330 },
  { width: 673, height: 841, insets: { top: 32, bottom: 24 }, bar: 76, keyboard: 330 },
  { width: 800, height: 1280, insets: { top: 24, bottom: 24 }, bar: 76, keyboard: 420 },
];
const each = (check: (on: Page, spot: (place: Place, typing?: boolean) => ReturnType<typeof spotOf>, said: string, screen: (typeof screens)[number]) => void) => {
  for (const screen of screens)
    for (const text of [1, 1.2]) {
      const { width, height, insets, bar, keyboard } = screen;
      const page = pageOf(width, height, insets, text);
      const typed = pageOf(width, height, insets, text, keyboard);
      check(page, (place, typing) => spotOf(place, page, { insets, bar, weighed: true, typing, typed }), `${width} by ${height} at ${text}`, screen);
    }
};

test('on the screen it was drawn for it’s as it was drawn', () => {
  const page = pageOf(drawn.width, drawn.height, drawn.insets);
  assert.deepEqual([page.ask, page.under, page.figure.size, page.go], [112, 146, 124, 770]);
  assert.deepEqual(answersOf(page, 4), { top: 566, row: 48, imports: 718 });
  assert.equal(answersOf(page, 3, true).top, 568);
  const typed = pageOf(drawn.width, drawn.height, drawn.insets, 1, 292);
  const at = (place: Place) => spotOf(place, page, { ...drawn, weighed: true, typed });
  for (const [place, y] of [['goal', 512], ['years', 402], ['gear', 408], ['weight', 496], ['protein', 466], ['color', 344], ['name', 318]] as const)
    assert.ok(Math.abs(at(place).y - y) < 7, `${place}: ${at(place).y} for ${y}`);
  for (const step of steps) if (step !== 'name') assert.ok(Math.abs(at(step).k - 1) < 0.03, `${step}: ${at(step).k}`);
});

test('the button is over the screen’s foot, and the question under Back', () => {
  each((page, _, said) => {
    assert.ok(page.height - page.go - GO >= 20, said);
    assert.ok(page.ask >= page.back + 44, said);
    assert.ok(page.wide >= 272 && page.wide <= 472, said);
  });
});

test('each picture stays between what’s over it and what’s under it', () => {
  each((page, spot, said) => {
    const { figure, go, under, wide, width } = page;
    // From each picture's middle, as drawn: how far up it goes, and down.
    const holds = (place: Place, up: number, down: number, from: number, to: number, typing = false) => {
      const { x, y, k } = spot(place, typing);
      assert.ok(y - up * k >= from - 1 && y + down * k <= to + 1, `${said}: ${place} ${Math.round(y - up * k)}–${Math.round(y + down * k)} in ${from}–${to}`);
      assert.equal(x, width / 2);
      assert.ok(k >= 0.3 && k <= 1.35, `${said}: ${place} ${k}`);
    };
    holds('goal', 232, 0, figure.top, answersOf(page, 4).top);
    holds('years', 112, 110, figure.top + figure.size * 0.86, answersOf(page, 3, true).top);
    holds('gear', 104, 100, figure.top + figure.size * 0.86, answersOf(page, 3).top);
    holds('days', 80, 78, figure.top + figure.size * 0.86, dayOf(page).top);
    holds('health', 68, 194, under, listOf(page).top);
    holds('weight', 134, 178, figure.top + figure.size * 0.86, go);
    holds('protein', 152, 152, figure.top + figure.size * 0.86, pairTop(page));
    const { hue, top } = colorsOf(page);
    holds('color', 82, 82, hue.top + hue.line * 0.8, top);
    holds('welcome', 90, 90, 0, welcomeOf(page).title);
    for (const place of ['signin', 'save', 'back'] as const) holds(place, 66, 66, under, go - 100);
    holds('weight', 134, 90, figure.top + figure.size * 0.8, keysTop(page) + 60, true);
    // Nothing's wider than the screen but the bars that run off it and the wheels.
    for (const [place, half] of [['goal', 163], ['gear', 170], ['health', 140], ['protein', 152], ['color', 134], ['welcome', 146]] as const) assert.ok(half * spot(place).k <= width / 2 - 8, `${said}: ${place}`);
    assert.ok(spot('days').wide === wide && LOGO > 0 && wheels.weight.r > 0);
  });
});

test('what’s written under the pictures keeps clear of the button', () => {
  each((page, _, said) => {
    const { go, under, figure } = page;
    const goal = answersOf(page, 4);
    assert.ok(goal.row >= 44 && goal.top + 4 * goal.row <= go - 11 && goal.top > figure.foot, `${said}: ${goal.top}`);
    const years = answersOf(page, 3, true);
    assert.ok(years.top + 3 * years.row <= years.imports && years.imports + 44 <= go, said);
    const day = dayOf(page);
    assert.ok(day.top > figure.foot + 60 && day.top + day.tall <= go - 13, `${said}: ${day.top}`);
    const list = listOf(page);
    assert.ok(list.top > under + 100 && list.top + list.tall <= go - 17, said);
    for (const rows of [2, 3]) {
      const { tops, strokes, k } = dailyOf(page, rows);
      assert.ok(tops[0] >= under && tops[rows - 1] + strokes + 20 * k <= go, `${said}: ${tops}`);
      for (let i = 1; i < rows; i++) assert.ok(tops[i] - tops[i - 1] >= strokes + 20 * k, `${said}: rows ${tops}`);
      // A finger may start a swipe anywhere but on their buttons, which are over their strokes.
      const held = heldOf('daily', page, rows);
      assert.equal(held.length, rows);
      held.forEach((area, i) => {
        assert.ok(area.right - area.left <= 126 && area.foot - area.top <= 64 && area.right < page.width, `${said}: ${JSON.stringify(area)}`);
        assert.ok(area.top >= tops[i] - 6 && area.foot <= tops[i] + strokes, `${said}: ${JSON.stringify(area)} on ${tops[i]}`);
      });
    }
    // The day's workout is taken along its whole line, under the day's name and over what it trains.
    const turns = turnsOf(page);
    assert.deepEqual(heldOf('days', page, 3), [turns]);
    assert.ok(turns.left >= 0 && turns.right <= page.width && turns.foot - turns.top >= 44, `${said}: ${JSON.stringify(turns)}`);
    assert.ok(turns.top > dayOf(page).top + 10 && turns.foot < go, `${said}: ${JSON.stringify(turns)}`);
    for (const area of heldOf('protein', page, 3)) assert.ok(area.top > figure.foot && area.foot < go && area.right - area.left <= 68, said);
    assert.deepEqual(heldOf('weight', page, 3), []);
    for (const count of [2, 3]) {
      const { tall, tops, words } = tellsOf(page, count);
      assert.equal(tops.length, count);
      assert.ok(tall >= 92 && tops[0] >= under && tops[count - 1] + tall <= go - 11 && tops[1] - tops[0] >= tall + 6, `${said}: ${tall} ${tops}`);
      // Its longest line fits beside the switch, or its words are as small as they get.
      assert.ok(words <= 16 && (words === 12.5 || words * 12.5 * page.text <= page.wide - 140), `${said}: ${words}`);
    }
    const { cell, gap, top, hue } = colorsOf(page);
    assert.ok(cell >= 44 && 6 * cell <= page.wide + 24 && top + 3 * cell + 2 * gap <= go - 12 && top > hue.top + hue.line + 40, `${said}: ${cell} ${top}`);
    const { title, line } = welcomeOf(page);
    assert.ok(line + 2 * 27 * page.text <= go - 16 && title + 56 <= line + 12, said);
  });
});

test('Plus has its picture, five names, the prices and the links between its title and its button', () => {
  const page = pageOf(drawn.width, drawn.height, drawn.insets);
  const { picture, names, prices, links } = plusOf(page);
  assert.deepEqual([names, prices, links].map(({ top }) => Math.round(top)), [342, 594, 696]);
  assert.ok(Math.abs(picture.y - 240) < 1 && names.row === 44 && names.size === 23, `${picture.y} ${names.row}`);
  each((page, spot, said) => {
    for (const priced of [true, false]) {
      const { picture, names, prices, links } = plusOf(page, priced);
      const { y, k } = spotOf('plus', page, { insets: drawn.insets, bar: 0, weighed: false, single: !priced });
      assert.deepEqual([y, k], [picture.y, picture.k]);
      // What's written among the pieces goes as far as they do.
      assert.ok(k >= 0.45 && y - 68 * k >= page.under && y + 68 * k <= names.top, `${said}: ${y} ${k} in ${page.under}–${names.top}`);
      assert.ok(names.row >= 34 && names.top + 5 * names.row <= prices.top - (priced ? 8 : 0) + 1e-6, `${said}: ${names.row}`);
      assert.ok(prices.tall === 0 || prices.tall >= 74, said);
      // A link is taller than its word, which has room on both sides.
      assert.ok(links.tall >= 44 && links.top + 22 - 9 * page.text >= prices.top + prices.tall + 4 && links.top + 22 + 9 * page.text <= page.go - 4, `${said}: ${links.top}`);
    }
    assert.ok(spot('plus').wide === page.wide);
  });
});

test('what Plus gave has the logo over it, and a row for each', () => {
  const page = pageOf(drawn.width, drawn.height, drawn.insets);
  const { logo, title, said, rows } = yoursOf(page);
  assert.deepEqual([title.top, title.size, said, rows.top, rows.each].map(Math.round), [312, 42, 412, 472, 50]);
  assert.ok(Math.abs(logo.y - 172) < 1.5 && Math.abs(logo.k - 1) < 0.01, `${logo.y} ${logo.k}`);
  each((page, spot, where) => {
    const { logo, title, said, rows } = yoursOf(page);
    const { insets } = drawn;
    assert.deepEqual(spotOf('yours', page, { insets, bar: 0, weighed: false }).y, logo.y);
    // The plus beside it is what's highest, and it's clear of the line for how far they are.
    assert.ok(logo.k >= 0.35 && logo.y - 62 * logo.k >= page.back + 35 && logo.y + 76 * logo.k <= title.top, `${where}: ${logo.y} ${logo.k} over ${title.top}`);
    assert.ok(title.top + 2 * title.line <= said && said + 22 * page.text <= rows.top, where);
    assert.ok(rows.each >= 44 && rows.top + 5 * rows.each <= page.go - 12, `${where}: ${rows.each}`);
    assert.ok(spot('yours').x === page.width / 2);
  });
});

test('the name stands on its line over the keyboard', () => {
  each((page, spot, said, { width, height, insets, keyboard }) => {
    const typed = pageOf(width, height, insets, page.text, keyboard);
    const { line, top, tall } = nameOf(typed);
    assert.ok(top >= typed.under - 6 && top + tall >= line - 12 && line <= typed.go - 14, `${said}: ${top} ${line} ${typed.go}`);
    assert.equal(spot('name').y, line);
    assert.equal(typed.figure.size, page.figure.size);
  });
});

test('the week’s plates are where Today has them', () => {
  each((page, spot, said, { insets, bar }) => {
    const { x, y, wide, k } = spot('today');
    const size = Math.min(44, Math.floor((page.width - 72) / 7));
    assert.ok(Math.abs(x - wide / 2 - (17 + size / 2)) < 1e-9, said);
    assert.equal(y, todayOf(page, { insets, bar }).height + 14 + size / 2);
    assert.ok(Math.abs(k * 44 - size) < 1e-9);
  });
});
