// Poses the first screen's lift with the app's own solver, for `welcome.py` to take its pictures.
//
//   npx tsx scripts/one/welcome.ts > poses.json
//
// One pose for each picture, as `scripts/body-motion.ts` writes them, and where its hands hold the bar.
import { Matrix4 } from 'three';

import { clips, poseAt } from '../../src/lib/motion/clips';
import { createPoser, rigBones } from '../../src/lib/motion/solver';
import { lifted, PULL } from '../../src/lib/welcome/pull';

const clip = clips.find((c) => c.id === 'deadlift');
if (!clip) throw new Error('No deadlift clip');

const poser = createPoser();
const basis = new Matrix4();
const rows = (m: Matrix4) => Array.from(m.elements, (v) => Math.round(v * 1e6) / 1e6);
const poses = Array.from({ length: PULL + 1 }, (_, i) => {
  const up = lifted(i);
  poser.solve(clip, poseAt(clip, up));
  return {
    up,
    basis: rigBones.map((_, b) => {
      const on = poser.parent[b] < 0 ? poser.rest[b] : new Matrix4().multiplyMatrices(poser.posed[poser.parent[b]], poser.offset[b]);
      return rows(basis.copy(on).invert().multiply(poser.posed[b]));
    }),
    bar: rows(poser.held[0]).slice(12, 15),
  };
});
process.stdout.write(JSON.stringify(poses));
