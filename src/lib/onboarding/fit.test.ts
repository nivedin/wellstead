/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { fitPlinth, OVER, pageOf } from './fit';

describe('the plinth on its page', () => {
  it('is at its own size on the screen it was drawn for', () => {
    const page = pageOf(390, 844, { top: 47, bottom: 34 });
    assert.equal(page.go, 740);
    assert.equal(page.go - OVER.steps, 622);
    assert.deepEqual(fitPlinth(page), { k: 1, x: 0, y: 0 });
  });

  it('stays between the page’s top and the button on any other, in the middle', () => {
    for (const { width, height, insets } of [
      { width: 320, height: 568, insets: { top: 20, bottom: 0 } },
      { width: 375, height: 667, insets: { top: 20, bottom: 0 } },
      { width: 360, height: 640, insets: { top: 24, bottom: 48 } },
      { width: 428, height: 926, insets: { top: 47, bottom: 34 } },
      { width: 440, height: 956, insets: { top: 62, bottom: 34 } },
      { width: 800, height: 1280, insets: { top: 24, bottom: 24 } },
    ]) {
      const page = pageOf(width, height, insets);
      const { k, x, y } = fitPlinth(page);
      assert.ok(page.foot >= 20 && height - page.go - 64 === page.foot);
      assert.ok(Math.abs(y + 740 * k - page.go) < 1e-6, `${width}`);
      assert.ok(y + 136 * k >= page.under - 1e-6, `${width}: ${y + 136 * k} ${page.under}`);
      assert.ok(Math.abs(x + 195 * k - width / 2) < 1e-6);
      assert.ok(k > 0.35, `${width}: ${k}`);
    }
  });
});
