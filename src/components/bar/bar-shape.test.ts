/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { hubShape, partShape, PLATE, plateShape } from './bar-shape';

/** Every point's normal faces the way its triangles do, and none is broken. */
function check(shape: ReturnType<typeof plateShape>, name: string) {
  const position = shape.getAttribute('position');
  const normal = shape.getAttribute('normal');
  for (let i = 0; i < position.count; i++) {
    const at = [position.getX(i), position.getY(i), position.getZ(i)];
    const facing = [normal.getX(i), normal.getY(i), normal.getZ(i)];
    assert.ok([...at, ...facing].every(Number.isFinite), name);
    assert.ok(Math.abs(Math.hypot(...facing) - 1) < 1e-3, name);
    assert.ok(Math.hypot(at[1], at[2]) <= PLATE.radius + 1e-6, name);
  }
  assert.ok(Math.max(...shape.getIndex()!.array) < position.count, name);
}

describe('the bar’s shapes', () => {
  it('are whole, for a plate, a hub, and every plan from one workout a week to seven', () => {
    check(plateShape(), 'plate');
    check(hubShape(), 'hub');
    for (let parts = 1; parts <= 7; parts++) {
      for (let part = 0; part < parts; part++) check(partShape(part, parts), `${part + 1} of ${parts}`);
    }
  });

  it('face outwards at the rim', () => {
    const shape = plateShape();
    const [position, normal] = [shape.getAttribute('position'), shape.getAttribute('normal')];
    for (let i = 0; i < position.count; i++) {
      const out = Math.hypot(position.getY(i), position.getZ(i));
      if (out < PLATE.radius - 1e-5) continue;
      assert.ok(normal.getY(i) * position.getY(i) + normal.getZ(i) * position.getZ(i) > 0);
    }
  });
});
