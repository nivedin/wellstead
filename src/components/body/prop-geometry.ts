import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Matrix4, Vector3 } from 'three';

import { props, type PropMaterial, type PropMotion, type PropName, type PropPart } from '@/lib/motion/props';
import { partMatrix } from '@/lib/motion/solver';

/** Steps round each rounded edge of a cushion. */
const ROUND_STEPS = 3;

/**
 * A box `[x, y, z]` with every edge and corner rounded by `r`: a box divided so its outer rows of
 * vertices lie on the rounding, each pushed out from the inner box along its own normal.
 */
export function roundedBox(sx: number, sy: number, sz: number, r: number, steps = ROUND_STEPS) {
  const half = [sx / 2, sy / 2, sz / 2];
  const radius = Math.min(r, ...half.map((h) => h * 0.999));
  const n = steps * 2 + 1;
  const geometry = new BoxGeometry(2, 2, 2, n, n, n);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const d = new Vector3();
  const inner = new Vector3();
  for (let v = 0; v < position.count; v++) {
    for (let axis = 0; axis < 3; axis++) {
      const i = Math.round(((position.getComponent(v, axis) + 1) * n) / 2);
      const side = i <= steps ? -1 : 1;
      const c = i <= steps ? (steps - i) / steps : (i - steps - 1) / steps;
      inner.setComponent(axis, side * (half[axis] - radius));
      d.setComponent(axis, side * c);
    }
    d.normalize();
    position.setXYZ(v, inner.x + d.x * radius, inner.y + d.y * radius, inner.z + d.z * radius);
    normal.setXYZ(v, d.x, d.y, d.z);
  }
  return geometry;
}

/**
 * An outline of `[x, radius]` points turned round X in `sides` steps. Each stretch of the outline keeps
 * its own normal, so a plate's rim and hub stay crisp while it is smooth all the way round.
 */
export function latheGeometry(outline: readonly (readonly [number, number])[], sides: number, closed = false) {
  const points = closed ? [...outline, outline[0]] : outline;
  // Which way the outline runs, closed along the axis if open, says which side is out.
  const loop = closed ? outline : [...outline, [outline[outline.length - 1][0], 0] as const, [outline[0][0], 0] as const];
  let area = 0;
  for (let j = 0; j < loop.length; j++) {
    const [x0, r0] = loop[j];
    const [x1, r1] = loop[(j + 1) % loop.length];
    area += x0 * r1 - x1 * r0;
  }
  const out = area > 0 ? -1 : 1;

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const face = new Vector3();
  for (let j = 0; j < points.length - 1; j++) {
    const [x0, r0] = points[j];
    const [x1, r1] = points[j + 1];
    const length = Math.hypot(x1 - x0, r1 - r0);
    if (length < 1e-9) continue;
    // The stretch's normal in the outline's plane: along the radius for a side, along X for a face.
    const nx = (-(r1 - r0) / length) * out;
    const nr = ((x1 - x0) / length) * out;
    const base = positions.length / 3;
    for (let i = 0; i <= sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      positions.push(x0, r0 * cos, r0 * sin, x1, r1 * cos, r1 * sin);
      normals.push(nx, nr * cos, nr * sin, nx, nr * cos, nr * sin);
    }
    for (let i = 0; i < sides; i++) {
      const p = base + i * 2;
      for (const [u, v, w] of [
        [p, p + 2, p + 3],
        [p, p + 3, p + 1],
      ]) {
        a.fromArray(positions, u * 3);
        b.fromArray(positions, v * 3);
        c.fromArray(positions, w * 3);
        face.subVectors(b, a).cross(c.sub(a));
        // A turn round a point on the axis has no area: nothing to draw.
        if (face.lengthSq() < 1e-16) continue;
        const facing = face.x * normals[u * 3] + face.y * normals[u * 3 + 1] + face.z * normals[u * 3 + 2];
        if (facing >= 0) indices.push(u, v, w);
        else indices.push(u, w, v);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setIndex(indices);
  return geometry;
}

/** One part's shape in its piece's space. */
export function partGeometry(part: PropPart) {
  let geometry: BufferGeometry;
  if (part.kind === 'cylinder') {
    const [radius, length] = part.size;
    // Three's cylinders stand along Y; the equipment's lie along X.
    geometry = new CylinderGeometry(radius, radius, length, part.sides).rotateZ(Math.PI / 2);
  } else if (part.kind === 'lathe') {
    geometry = latheGeometry(part.outline, part.sides, part.closed);
  } else if (part.round) {
    geometry = roundedBox(part.size[0], part.size[1], part.size[2], part.round);
  } else {
    geometry = new BoxGeometry(part.size[0], part.size[1], part.size[2]);
  }
  return geometry.applyMatrix4(partMatrix(part, new Matrix4()));
}

/** Shapes made into one, so a piece draws in a call for each material instead of one for each part. */
export function mergeGeometries(geometries: BufferGeometry[]) {
  let vertices = 0;
  let count = 0;
  for (const g of geometries) {
    vertices += g.getAttribute('position').count;
    count += g.index ? g.index.count : g.getAttribute('position').count;
  }
  const positions = new Float32Array(vertices * 3);
  const normals = new Float32Array(vertices * 3);
  const indices = vertices > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  let v = 0;
  let k = 0;
  for (const g of geometries) {
    const position = g.getAttribute('position');
    positions.set(position.array as Float32Array, v * 3);
    normals.set(g.getAttribute('normal').array as Float32Array, v * 3);
    if (g.index) for (let i = 0; i < g.index.count; i++) indices[k++] = g.index.getX(i) + v;
    else for (let i = 0; i < position.count; i++) indices[k++] = i + v;
    v += position.count;
  }
  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(positions, 3));
  merged.setAttribute('normal', new BufferAttribute(normals, 3));
  merged.setIndex(new BufferAttribute(indices, 1));
  return merged;
}

/** A piece's shapes, one for each material, the still parts apart from each kind of moving part. */
export function propGeometries(name: PropName) {
  const groups = new Map<string, { material: PropMaterial; moves?: PropMotion; parts: BufferGeometry[] }>();
  for (const part of props[name]) {
    const key = `${part.material}:${part.moves ?? ''}`;
    if (!groups.has(key)) groups.set(key, { material: part.material, moves: part.moves, parts: [] });
    groups.get(key)!.parts.push(partGeometry(part));
  }
  return [...groups.values()].map(({ material, moves, parts }) => {
    const geometry = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    return { material, moves, geometry };
  });
}

/** How many triangles a piece draws. */
export function propTriangles(name: PropName) {
  return propGeometries(name).reduce((sum, { geometry }) => {
    const n = geometry.index!.count / 3;
    geometry.dispose();
    return sum + n;
  }, 0);
}

