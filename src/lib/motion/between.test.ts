/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Matrix4, Vector3 } from 'three';

import { createBetween } from './between';
import { clips, poseAt } from './clips';
import { BONE_COUNT, createPoser, rigBones } from './solver';

const clipOf = (id: string) => clips.find((clip) => clip.id === id)!;
/** The body's bones, `p` of the way into a clip's rep. */
function posed(id: string, p = 0): Matrix4[] {
  const [poser, clip] = [createPoser(), clipOf(id)];
  poser.solve(clip, poseAt(clip, p));
  return poser.posed.map((bone) => bone.clone());
}
const place = (bone: Matrix4) => new Vector3().setFromMatrixPosition(bone);
const boneOf = (name: string) => rigBones.findIndex((bone) => bone.name === name);
/** From an arm to its hand, and so on: bones that hang from the end of another, and so are always as far from it. */
const joined = rigBones.flatMap((bone, i) => (bone.parent && bone.connect ? [[boneOf(bone.parent), i]] : []));
const between = [
  ['bicep_curl', 'bent_over_row'],
  ['leg_press', 'kettlebell_swing'],
  ['push_up', 'lat_pulldown'],
  ['deadlift', 'pull_up'],
] as const;

describe('createBetween', () => {
  it('sets off from the lift before and ends in the next', () => {
    for (const [from, to] of between) {
      const [was, will] = [posed(from, 0.6), posed(to)];
      const [body, out] = [createBetween(), Array.from({ length: BONE_COUNT }, () => new Matrix4())];
      body.leave(was);
      for (const [t, there] of [
        [0, was],
        [1, will],
      ] as const) {
        body.mix(will, t, out);
        out.forEach((bone, i) =>
          bone.elements.forEach((v, k) =>
            assert.ok(Math.abs(v - there[i].elements[k]) < 1e-4, `${from} to ${to}, at ${t}: ${rigBones[i].name}`),
          ),
        );
      }
    }
  });

  it('keeps every limb its length on the way, and moves without a jump', () => {
    for (const [from, to] of between) {
      const [was, will] = [posed(from, 0.6), posed(to)];
      const [body, out] = [createBetween(), Array.from({ length: BONE_COUNT }, () => new Matrix4())];
      body.leave(was);
      let last = was.map(place);
      for (let step = 1; step <= 40; step++) {
        body.mix(will, step / 40, out);
        const now = out.map(place);
        for (const [parent, child] of joined) {
          const long = place(was[child]).distanceTo(place(was[parent]));
          assert.ok(
            Math.abs(now[child].distanceTo(now[parent]) - long) < 2e-3,
            `${from} to ${to}: ${rigBones[child].name} came off`,
          );
        }
        now.forEach((at, i) =>
          assert.ok(at.distanceTo(last[i]) < 0.12, `${from} to ${to}: ${rigBones[i].name} jumped`),
        );
        last = now;
      }
    }
  });
});
