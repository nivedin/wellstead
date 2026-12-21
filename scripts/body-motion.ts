// Poses one clip with the app's own solver, for Blender to draw: `scripts/body-rig/preview.py` renders
// what this writes, so a preview shows exactly what the app plays.
//
//   npx tsx scripts/body-motion.ts <clip id> [poses] > frames.json
//
// Matrices are Blender's (Z up), column-major as three.js keeps them: each bone's rest frame, then for
// each pose each bone's turn on its parent (Blender's matrix_basis), its posed frame, and the held things.
import { Matrix4 } from 'three';

import { clips, poseAt } from '../src/lib/motion/clips';
import { propColors, props } from '../src/lib/motion/props';
import { clipBounds, createPoser, fixedProps, heldProps, rigBones } from '../src/lib/motion/solver';

const [id, count = '4'] = process.argv.slice(2);
const clip = clips.find((c) => c.id === id);
if (!clip) throw new Error(`No clip ${id}; there are ${clips.map((c) => c.id).join(', ')}`);

const poser = createPoser();
const rows = (m: Matrix4) => Array.from(m.elements, (v) => Math.round(v * 1e6) / 1e6);
const basis = new Matrix4();
const poses = Array.from({ length: Number(count) }, (_, n) => {
  const p = Number(count) > 1 ? n / (Number(count) - 1) : 0;
  const miss = poser.solve(clip, poseAt(clip, p));
  return {
    p,
    miss,
    basis: rigBones.map((_, i) => {
      const on = poser.parent[i] < 0 ? poser.rest[i] : new Matrix4().multiplyMatrices(poser.posed[poser.parent[i]], poser.offset[i]);
      return rows(basis.copy(on).invert().multiply(poser.posed[i]));
    }),
    posed: poser.posed.map(rows),
    held: heldProps(clip).map((_, i) => rows(poser.held[i])),
  };
});
const { low, high } = clipBounds(clip, poser);
process.stdout.write(
  JSON.stringify({
    clip: clip.id,
    rest: poser.rest.map(rows),
    poses,
    heldProps: heldProps(clip),
    fixed: fixedProps(clip).map(({ prop, matrix }) => ({ prop, matrix: rows(matrix) })),
    props,
    colors: propColors,
    views: clip.views,
    centre: low.clone().add(high).multiplyScalar(0.5).toArray(),
    radius: high.clone().sub(low).length() / 2,
  }),
);
