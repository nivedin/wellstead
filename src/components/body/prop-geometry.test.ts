/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Box3, BufferGeometry, Vector3 } from 'three';

import { props, type PropName } from '@/lib/motion/props';

import { latheGeometry, propGeometries, roundedBox } from './prop-geometry';

const names = Object.keys(props) as PropName[];

/** Every triangle wound so it faces the way its normals point, and every normal a unit long. */
function assertFacing(geometry: BufferGeometry, label: string) {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const index = geometry.index!;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const n = new Vector3();
  for (let v = 0; v < normal.count; v++) {
    n.fromBufferAttribute(normal, v);
    assert.ok(Math.abs(n.length() - 1) < 1e-4, `${label} normal ${v} is a unit long`);
    assert.ok([0, 1, 2].every((k) => Number.isFinite(position.getComponent(v, k))), `${label} vertex ${v}`);
  }
  for (let t = 0; t < index.count; t += 3) {
    a.fromBufferAttribute(position, index.getX(t));
    b.fromBufferAttribute(position, index.getX(t + 1));
    c.fromBufferAttribute(position, index.getX(t + 2));
    const face = b.sub(a).cross(c.sub(a));
    if (face.lengthSq() < 1e-14) continue;
    n.fromBufferAttribute(normal, index.getX(t))
      .add(new Vector3().fromBufferAttribute(normal, index.getX(t + 1)))
      .add(new Vector3().fromBufferAttribute(normal, index.getX(t + 2)));
    assert.ok(face.dot(n) > 0, `${label} triangle ${t / 3} faces out`);
  }
}

describe('equipment geometry', () => {
  it('keeps every piece light: a few thousand triangles in a few meshes', () => {
    for (const name of names) {
      const meshes = propGeometries(name);
      const triangles = meshes.reduce((sum, { geometry }) => sum + geometry.index!.count / 3, 0);
      assert.ok(triangles <= 6000, `${name} draws ${triangles} triangles`);
      assert.ok(meshes.length <= 8, `${name} draws in ${meshes.length} meshes`);
    }
  });

  it('builds every piece facing out, its normals whole', () => {
    for (const name of names) propGeometries(name).forEach(({ geometry, material }) => assertFacing(geometry, `${name} ${material}`));
  });

  it('rounds a box to exactly its size', () => {
    const geometry = roundedBox(0.3, 1.2, 0.08, 0.025);
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new Vector3());
    assert.ok(size.distanceTo(new Vector3(0.3, 1.2, 0.08)) < 1e-6, `${size.toArray()}`);
    assertFacing(geometry, 'rounded box');
  });

  it('turns an outline into a solid as wide as its widest point, facing out either way round', () => {
    const outline = [
      [-0.02, 0.03],
      [-0.02, 0.2],
      [0.02, 0.2],
      [0.02, 0.03],
    ] as const;
    for (const points of [outline, [...outline].reverse()]) {
      const geometry = latheGeometry(points, 24, true);
      const bounds = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as never);
      assert.ok(Math.abs(bounds.max.y - 0.2) < 1e-6 && Math.abs(bounds.max.x - 0.02) < 1e-6);
      assertFacing(geometry, 'ring');
    }
  });
});
