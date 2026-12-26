/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { fitStep, footOf, GO, OVER, pageOf, type Pictured } from './fit';

const drawn = { width: 390, height: 844, insets: { top: 47, bottom: 34 } };
const page = pageOf(drawn.width, drawn.height, drawn.insets);

describe('a question on the screen it was drawn for', () => {
  it('has its parts where the page has them', () => {
    assert.deepEqual([page.back, page.bars, page.ask, page.go], [50, 72, 102, 740]);
    assert.equal(page.go - OVER.days, 602);
    assert.equal(page.go - OVER.steps, 622);
    assert.equal(page.go - OVER.note, 699);
  });

  it('has every picture at its own size, each as far down as it was put', () => {
    const at = (step: Pictured, rows = 0) => fitStep(step, page, footOf(step, page, rows, 48));
    assert.deepEqual(at('weight'), { k: 1, x: 0, y: 0 });
    assert.deepEqual(at('goal', 4), { k: 1, x: 0, y: 0 });
    assert.deepEqual(at('years', 3), { k: 1, x: 0, y: 22 });
    assert.deepEqual(at('color'), { k: 1, x: 0, y: 34 });
    assert.deepEqual(at('back'), { k: 1, x: 0, y: 14 });
    const typing = pageOf(drawn.width, drawn.height, drawn.insets, 336);
    assert.equal(typing.go, 428);
    assert.deepEqual(fitStep('name', typing, typing.go), { k: 1, x: 0, y: 34 });
  });
});

describe('on any other', () => {
  const screens = [
    { width: 320, height: 568, insets: { top: 20, bottom: 0 }, keyboard: 253 },
    { width: 375, height: 667, insets: { top: 20, bottom: 0 }, keyboard: 260 },
    { width: 360, height: 640, insets: { top: 24, bottom: 48 }, keyboard: 300 },
    { width: 428, height: 926, insets: { top: 47, bottom: 34 }, keyboard: 346 },
    { width: 440, height: 956, insets: { top: 62, bottom: 34 }, keyboard: 345 },
    { width: 800, height: 1280, insets: { top: 24, bottom: 24 }, keyboard: 420 },
  ];

  it('the picture stays between the question and what it stands over, in the middle', () => {
    for (const { width, height, insets, keyboard } of screens) {
      const rests = pageOf(width, height, insets);
      const types = pageOf(width, height, insets, keyboard);
      assert.ok(height - rests.go - GO >= 20);
      for (const [step, rows, foot] of [
        ['name', 0, 428],
        ['goal', 4, 528],
        ['years', 3, 576],
        ['days', 0, 740],
        ['weight', 0, 740],
        ['save', 0, 664],
        ['back', 0, 548],
      ] as const) {
        const on = step === 'name' ? types : rests;
        const under = footOf(step, on, rows, 48);
        const { k, x, y } = fitStep(step, on, under);
        const down = { name: 34, years: 22, save: 34, back: 14 }[step as string] ?? 0;
        assert.ok(Math.abs(y + (foot - down) * k - under) < 1e-6, `${width} ${step}`);
        assert.ok(y + (136 - down) * k >= on.under - 1e-6, `${width} ${step}: ${y + 136 * k} ${on.under}`);
        assert.ok(Math.abs(x + 195 * k - width / 2) < 1e-6);
        assert.ok(k > 0.35, `${width} ${step}: ${k}`);
      }
    }
  });
});
