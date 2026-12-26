/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { fitWelcome } from './fit';
import { curve, GLOWS, OPENED, opening, PULL_AT, said } from './opening';
import { between, flare, hang, lifted, PULL } from './pull';

const near = (a: number, b: number, by = 0.6) => assert.ok(Math.abs(a - b) <= by, `${a} isn't ${b}`);

describe('fitWelcome', () => {
  it('is the approved page on the phone it was drawn for', () => {
    const { fit, name, foot } = fitWelcome(390, 844, { top: 47, bottom: 34 }, 1);
    assert.equal(fit.k, 1);
    near(fit.y, 0);
    near(name, 560);
    near(844 - foot - 48, 761);
  });

  it('fills a larger phone from side to side', () => {
    const { fit } = fitWelcome(428, 926, { top: 47, bottom: 34 }, 1);
    near(fit.k * 390, 428);
    near(fit.x, 0);
  });

  it('keeps the logo under the status bar and the feet over the name, on every phone and with larger text', () => {
    for (const [width, height, top, bottom] of [[375, 667, 20, 0], [390, 844, 47, 34], [440, 956, 62, 34], [360, 640, 24, 24], [411, 914, 40, 24], [820, 1180, 24, 20]])
      for (const text of [1, 1.2, 1.5]) {
        const { fit, name, foot } = fitWelcome(width, height, { top, bottom }, text);
        assert.ok(fit.y + 80 * fit.k >= top + 20, `the logo at ${width} × ${height}`);
        assert.ok(fit.y + 525 * fit.k <= name - 34, `the feet at ${width} × ${height}`);
        assert.ok(fit.k > 0.4 && fit.k * 390 <= width + 0.01);
        assert.ok(foot >= 12);
      }
  });
});

describe('the opening', () => {
  it('starts as the splash screen is and ends with the room lit', () => {
    assert.deepEqual(opening(0), { cover: 1, flown: 0, flat: 1, glass: 0, lamp: 0, glow: 0 });
    const end = opening(OPENED);
    assert.deepEqual({ ...end, glow: 0 }, { cover: 0, flown: 1, flat: 0, glass: 1, lamp: 1, glow: 0 });
    near(end.glow, GLOWS, 1e-6);
    for (let place = 0; place < 4; place++) assert.equal(said(OPENED, place), 1);
  });

  it('is lit well before the lift starts, and nothing jumps from one frame to the next', () => {
    assert.ok(opening(PULL_AT).lamp > 0.5);
    let was = opening(0);
    for (let ms = 1000 / 60; ms <= OPENED; ms += 1000 / 60) {
      const now = opening(ms);
      for (const key of Object.keys(now) as (keyof typeof now)[]) assert.ok(Math.abs(now[key] - was[key]) < 0.3, `${key} at ${Math.round(ms)} ms`);
      was = now;
    }
  });

  it('draws the curves CSS has', () => {
    near(curve(0.5, 0.42, 0, 0.58, 1), 0.5, 1e-4);
    near(curve(0.3, 0, 0, 1, 1), 0.3, 1e-4);
    // By hand: x is a quarter at t = 0.508, where y is 0.778.
    near(curve(0.25, 0.32, 0.72, 0, 1), 0.778, 0.003);
  });
});

describe('the lift', () => {
  it('starts and ends at rest', () => {
    assert.equal(lifted(0), 0);
    near(lifted(PULL), 1, 1e-9);
    assert.ok(lifted(1) < 0.001 && 1 - lifted(PULL - 1) < 0.001);
  });

  it('finds the two pictures a height is between', () => {
    const stops = [0, 0.25, 0.5, 1];
    assert.deepEqual(between(0, stops), [0, 1, 0]);
    assert.deepEqual(between(0.375, stops), [1, 2, 0.5]);
    assert.deepEqual(between(1, stops), [2, 3, 1]);
    assert.deepEqual(between(0.4, [1]), [0, 0, 0]);
  });

  it('leaves the plates on the floor until the bar has bent, then carries them', () => {
    near(hang(0, 0, 0), 1.7, 1e-9);
    near(hang(2, 0.4, 0), 2.1, 1e-9);
    assert.ok(hang(20, 30, 0) < 2.7);
    near(hang(PULL, 200, 5000), 1.7, 1e-6);
    near(hang(PULL, 200, 0), 1.7, 1e-6);
    assert.equal(flare(PULL - 1, 100), 0);
    near(flare(PULL, 110), 0.34, 1e-9);
  });
});
