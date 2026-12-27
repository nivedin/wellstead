/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { accents, type AccentId } from '../../constants/accents';

import { accentMatrix, recolored } from './recolor';

const ids = Object.keys(accents) as AccentId[];

describe('accentMatrix', () => {
  it('leaves burgundy as it is', () => {
    accentMatrix('burgundy').forEach((v, i) => assert.ok(Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-9));
  });

  it('keeps every grey grey, whatever the accent', () => {
    for (const id of ids) {
      for (const grey of ['#000000', '#2C2C31', '#808080', '#FFFFFF']) {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(grey.slice(i, i + 2), 16));
        const made = recolored(grey, id);
        const [x, y, z] = [1, 3, 5].map((i) => parseInt(made.slice(i, i + 2), 16));
        assert.ok(Math.max(Math.abs(x - r), Math.abs(y - g), Math.abs(z - b)) <= 5, `${id}: ${grey} became ${made}`);
      }
    }
  });

  it('turns burgundy into the accent', () => {
    assert.equal(recolored(accents.burgundy.gradient.left, 'ember'), accents.ember.gradient.left.toLowerCase());
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(recolored('#C8234F', 'forest').slice(i, i + 2), 16));
    assert.ok(g > r * 1.5 && g > b, 'a lit muscle is green in forest');
  });
});
