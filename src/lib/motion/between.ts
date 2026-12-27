import { Matrix4, Quaternion, Vector3 } from 'three';

import { BONE_COUNT, rigBones } from './solver';

const parents = rigBones.map((bone) => rigBones.findIndex((other) => other.name === bone.parent));
const feet = ['foot.L', 'foot.R'].map((name) => rigBones.findIndex((bone) => bone.name === name));

/**
 * The body on its way out of one lift and into another. Every bone turns on the one it hangs from, so its limbs keep their
 * length, and the whole of it goes along with its feet, so they stay on the floor.
 */
export function createBetween() {
  const was = Array.from({ length: BONE_COUNT }, () => ({ at: new Vector3(), turn: new Quaternion() }));
  const stood = new Vector3();
  const [own, up] = [new Matrix4(), new Matrix4()];
  const [at, one, stands, goes] = Array.from({ length: 4 }, () => new Vector3());
  const [to, turn] = [new Quaternion(), new Quaternion()];

  /** Where bone `i` is on its parent. */
  const onParent = (posed: readonly Matrix4[], i: number) =>
    parents[i] < 0 ? own.copy(posed[i]) : own.multiplyMatrices(up.copy(posed[parents[i]]).invert(), posed[i]);
  /** Between the two feet. */
  const standing = (posed: readonly Matrix4[], out: Vector3) =>
    out.setFromMatrixPosition(posed[feet[0]]).add(one.setFromMatrixPosition(posed[feet[1]])).multiplyScalar(0.5);

  return {
    /** Sets off from where the body is. */
    leave(posed: readonly Matrix4[]) {
      was.forEach((bone, i) => onParent(posed, i).decompose(bone.at, bone.turn, one));
      standing(posed, stood);
    },
    /** The body `t` of the way from there to how it's posed, in `out`: each bone's place in the world. */
    mix(posed: readonly Matrix4[], t: number, out: Matrix4[]) {
      for (let i = 0; i < BONE_COUNT; i++) {
        onParent(posed, i).decompose(at, to, one);
        at.lerpVectors(was[i].at, at, t);
        turn.slerpQuaternions(was[i].turn, to, t);
        out[i].compose(at, turn, one.set(1, 1, 1));
        if (parents[i] >= 0) out[i].premultiply(out[parents[i]]);
      }
      const { x, y, z } = goes.lerpVectors(stood, standing(posed, stands), t).sub(standing(out, stands));
      for (const bone of out) for (const [k, by] of [x, y, z].entries()) bone.elements[12 + k] += by;
    },
  };
}
