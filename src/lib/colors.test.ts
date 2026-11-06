import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dimmed } from './colors';

describe('colors', () => {
  it('dims each channel', () => {
    assert.equal(dimmed('#804020', 0.5), '#402010');
  });
});
