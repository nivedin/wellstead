// Where the main joints land for one pose, for writing a clip's numbers from the rig rather than guesses:
//
//   npx tsx scripts/body-joints.ts '<pose JSON>' ['<clip fields JSON>']
//
// e.g. npx tsx scripts/body-joints.ts '{"pelvisRot":[65,0,0]}' '{"rootAt":[0,0,0.907]}'. Blender's space.
import { Vector3 } from 'three';
import type { Clip, Pose } from '../src/lib/motion/pose';
import { createPoser, rigBones } from '../src/lib/motion/solver';
const pose = JSON.parse(process.argv[2] ?? '{}') as Pose;
const clip = { id: 'probe', tempo: [1, 1], concentric: 'first', views: [], poses: [pose], ...JSON.parse(process.argv[3] ?? '{}') } as Clip;
const poser = createPoser();
const miss = poser.solve(clip, pose);
const at = (name: string, tail = false) => {
  const i = rigBones.findIndex((b) => b.name === name);
  return new Vector3(0, tail ? poser.lengths[i] : 0, 0).applyMatrix4(poser.posed[i]).toArray().map((v) => v.toFixed(3)).join(', ');
};
for (const [label, name, tail] of [
  ['hip L', 'thigh.L', false], ['knee L', 'shin.L', false], ['ankle L', 'foot.L', false],
  ['shoulder L', 'upper_arm.L', false], ['elbow L', 'forearm.L', false], ['wrist L', 'hand.L', false],
  ['neck base', 'neck', false], ['head top', 'head', true], ['chest front?', 'chest', true],
] as const) console.log(label.padEnd(12), at(name, tail));
console.log('short', poser.short.map((v) => v.toFixed(3)).join(' '), 'miss', miss.toFixed(3));
