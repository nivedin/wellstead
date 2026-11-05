import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dimmed, hueShifted, mixed } from './colors';

describe('colors', () => {
  it('dims each channel', () => {
    assert.equal(dimmed('#804020', 0.5), '#402010');
  });

  it('mixes two colours', () => {
    assert.equal(mixed('#000000', '#FFFFFF', 0.5), '#808080');
  });

  it('turns the hue', () => {
    assert.equal(hueShifted('#FF0000', 120), '#00ff00');
    assert.equal(hueShifted('#FF0000', -120), '#0000ff');
    assert.equal(hueShifted('#00FF00', 120), '#0000ff');
  });

  it('leaves greys alone', () => {
    assert.equal(hueShifted('#808080', 90), '#808080');
  });
});
