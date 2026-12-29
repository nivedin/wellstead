/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { accents, type Accent, type AccentId } from '../../constants/accents';

import { recolored } from './recolor';

const ids = Object.keys(accents) as AccentId[];
const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe('recolored', () => {
  it('leaves burgundy as it is', () => {
    for (const hex of ['#b0244f', '#e0607e', '#ffb3c3', '#5b0f28']) assert.equal(recolored(hex, 'burgundy'), hex);
  });

  it('keeps every grey grey, whatever the accent', () => {
    for (const id of ids) {
      for (const grey of ['#000000', '#2C2C31', '#808080', '#FFFFFF']) {
        const [was, made] = [parts(grey), parts(recolored(grey, id))];
        assert.ok(was.every((v, i) => Math.abs(v - made[i]) <= 5), `${id}: ${grey} became ${recolored(grey, id)}`);
      }
    }
  });

  it('turns burgundy into the accent', () => {
    assert.equal(recolored(accents.burgundy.gradient.left, 'ember'), accents.ember.gradient.left.toLowerCase());
    const [r, g, b] = parts(recolored('#C8234F', 'forest'));
    assert.ok(g > r * 1.5 && g > b, 'a lit muscle is green in forest');
  });

  it("gives a blend one of its colours where it's bright, and the other where it's dark", () => {
    for (const id of ids) {
      const { gradient, blends }: Accent = accents[id];
      if (!blends) continue;
      const burgundy = accents.burgundy.gradient.left;
      assert.equal(recolored(burgundy, id, 1), gradient.right.toLowerCase());
      assert.equal(recolored(burgundy, id, 0), gradient.left.toLowerCase());
      // As bright as a lit muscle's brightest, and as dark as where its light ends.
      assert.equal(recolored('#FF8FA8', id), recolored('#FF8FA8', id, 1));
      assert.equal(recolored('#2A0913', id), recolored('#2A0913', id, 0));
    }
  });
});
