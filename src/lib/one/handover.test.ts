/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { handover, restStill } from './handover';

describe('handover', () => {
  it('shows a logged rep before the set goes, and only for a logged one', () => {
    const logged = handover('lift', 'rest', true, false);
    assert.ok(logged.rep > 0);
    assert.ok(logged.out.scene.wait > logged.rep / 2);
    assert.equal(handover('lift', 'rest', false, false).rep, 0);
    assert.equal(handover('rest', 'lift', true, false).rep, 0);
  });

  it('waits for no rep with Reduce Motion, and is never left with an empty stage', () => {
    for (const from of ['lift', 'figure'] as const) {
      const { rep, out, gone } = handover(from, 'rest', true, true);
      assert.equal(rep, 0);
      assert.equal(out.scene.wait, 0);
      assert.ok(restStill.wait < gone);
    }
  });

  it('keeps a scene until it has faded', () => {
    for (const from of ['lift', 'figure', 'rest'] as const)
      for (const to of ['lift', 'figure', 'rest'] as const)
        for (const logged of [true, false])
          for (const still of [true, false]) {
            const { out, gone } = handover(from, to, logged, still);
            assert.ok(gone >= out.scene.wait + out.scene.ms);
            assert.ok(gone >= out.number.wait + out.number.ms);
          }
  });
});
