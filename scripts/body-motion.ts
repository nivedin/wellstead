// Poses one clip with the app's own solver, for Blender to draw: `scripts/body-rig/preview.py` renders
// what this writes, so a preview shows exactly what the app plays.
//
//   npx tsx scripts/body-motion.ts <clip id> [poses] > frames.json
//
// Matrices are Blender's (Z up), column-major as three.js keeps them: each bone's rest frame, then for
// each pose each bone's turn on its parent (Blender's matrix_basis), its posed frame, and the held things.
import { Matrix4, Vector3 } from 'three';

import { clips, poseAt } from '../src/lib/motion/clips';
import { bandShift, clipReach, frameView } from '../src/lib/motion/framing';
import { createMechanism } from '../src/lib/motion/mechanism';
import { props, type PropMaterial } from '../src/lib/motion/props';
import { clipBounds, createPoser, fixedProps, heldProps, rigBones } from '../src/lib/motion/solver';

/** What the equipment is made of, in linear light. */
const colors: Record<PropMaterial, [number, number, number]> = {
  frame: [0.075, 0.08, 0.09],
  steel: [0.52, 0.54, 0.57],
  iron: [0.03, 0.03, 0.034],
  pad: [0.016, 0.016, 0.018],
};

const [id, count = '4'] = process.argv.slice(2);
const clip = clips.find((c) => c.id === id);
if (!clip) throw new Error(`No clip ${id}; there are ${clips.map((c) => c.id).join(', ')}`);

const poser = createPoser();
const mechanism = createMechanism(clip, poser);
const rows = (m: Matrix4) => Array.from(m.elements, (v) => Math.round(v * 1e6) / 1e6);
const basis = new Matrix4();
const poses = Array.from({ length: Number(count) }, (_, n) => {
  const p = Number(count) > 1 ? n / (Number(count) - 1) : 0;
  const miss = poser.solve(clip, poseAt(clip, p));
  mechanism.update();
  return {
    p,
    miss,
    lifts: [...mechanism.lifts],
    turns: [...mechanism.turns],
    basis: rigBones.map((_, i) => {
      const on = poser.parent[i] < 0 ? poser.rest[i] : new Matrix4().multiplyMatrices(poser.posed[poser.parent[i]], poser.offset[i]);
      return rows(basis.copy(on).invert().multiply(poser.posed[i]));
    }),
    posed: poser.posed.map(rows),
    held: heldProps(clip).map(({ at }) => rows(poser.held[at])),
    feet: clip.feetProp ? rows(poser.feet) : null,
    cables: Array.from({ length: poser.cables.count }, (_, c) => ({
      from: poser.cables[c].from.toArray(),
      to: poser.cables[c].to.toArray(),
      r: poser.cables[c].r,
    })),
  };
});
const { low, high } = clipBounds(clip, poser);
// The app's own camera for each view, on a 428 × 400 point How-To, in Blender's space (Z up).
const app = { fov: 26, width: 428, height: 400, band: { top: 12 / 400, bottom: 64 / 400, side: 12 / 428 } };
const reach = clipReach(clip, poser);
const cameras = Object.fromEntries(
  clip.views.map((v) => {
    const framed = frameView(reach, new Vector3(...v.dir), app.fov, app.width / app.height, app.band, new Vector3(0, 0, 1));
    return [v.id, { eye: framed.eye.toArray(), target: framed.target.toArray() }];
  }),
);
process.stdout.write(
  JSON.stringify({
    clip: clip.id,
    rest: poser.rest.map(rows),
    poses,
    heldProps: heldProps(clip).map(({ prop }) => prop),
    feetProp: clip.feetProp?.prop ?? null,
    fixed: fixedProps(clip).map(({ prop, matrix }) => ({
      prop,
      matrix: rows(matrix),
      pivot: new Vector3(...(clip.arc ?? [0, 0, 0])).applyMatrix4(matrix.clone().invert()).toArray(),
    })),
    props,
    colors,
    views: clip.views,
    app: { ...app, shift: bandShift(app.band), cameras },
    centre: low.clone().add(high).multiplyScalar(0.5).toArray(),
    radius: high.clone().sub(low).length() / 2,
  }),
);
