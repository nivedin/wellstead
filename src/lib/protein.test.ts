/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { proteinSum } from './protein';

describe('proteinSum', () => {
  it('goes by the weight and what’s trained for, in steps of 5 g', () => {
    assert.equal(proteinSum('muscle', 80, 180).grams, 145);
    assert.equal(proteinSum('lean', 80, 180).grams, 160);
    assert.equal(proteinSum('fitness', 80, 180).grams, 110);
  });

  it('counts a quarter of what’s over a usual weight, once the height is known', () => {
    const { over, counted, grams } = proteinSum('muscle', 120, 175);
    assert.equal(Math.round(over!), 77);
    assert.equal(Math.round(counted), 87);
    assert.equal(grams, 155);
    assert.equal(proteinSum('muscle', 120, null).grams, 215);
  });

  it('stays on the dial', () => {
    assert.equal(proteinSum('lean', 250, null).grams, 300);
    assert.equal(proteinSum('fitness', 25, null).grams, 40);
  });
});
