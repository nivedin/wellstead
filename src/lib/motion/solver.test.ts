/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Matrix4, Vector3 } from 'three';

import { clips, phase, poseAt, repSeconds, type Clip } from './clips';
import { createPoser, eulerMatrix, heldProps, restFrame, rigBones } from './solver';

const poser = createPoser();
const bone = (name: string) => rigBones.findIndex((b) => b.name === name);
const column = (m: Matrix4, i: number) => new Vector3().setFromMatrixColumn(m, i);
const head = (i: number) => new Vector3().setFromMatrixPosition(poser.posed[i]);
const tail = (i: number) => new Vector3(0, poser.lengths[i], 0).applyMatrix4(poser.posed[i]);
const near = (a: number, b: number, within: number, what: string) => assert.ok(Math.abs(a - b) <= within, `${what}: ${a} vs ${b}`);
const shares = [0, 0.25, 0.5, 0.75, 1];

/** Where a hand closes round its handle, from its frame: as the solver places the wrist, undone. */
const gripPoint = (hand: number) =>
  head(hand).addScaledVector(column(poser.posed[hand], 1), 0.08).addScaledVector(column(poser.posed[hand], 2), 0.022);

describe('pose solver', () => {
  it('frames each bone at rest from its head, along it, its Z where the rig says', () => {
    for (const b of rigBones) {
      const m = restFrame(b);
      assert.ok(new Vector3().setFromMatrixPosition(m).distanceTo(new Vector3().fromArray(b.head)) < 1e-9);
      const along = new Vector3().fromArray(b.tail).sub(new Vector3().fromArray(b.head)).normalize();
      near(column(m, 1).dot(along), 1, 1e-9, `${b.name} Y`);
      assert.ok(column(m, 2).dot(new Vector3().fromArray(b.z)) > 0, `${b.name} Z`);
      near(m.determinant(), 1, 1e-9, `${b.name} det`);
    }
  });

  it('turns X first, then Y, then Z, as Blender does', () => {
    const x = new Vector3(1, 0, 0).applyMatrix4(eulerMatrix([90, 0, 90]));
    assert.ok(x.distanceTo(new Vector3(0, 1, 0)) < 1e-9, x.toArray().join());
    const y = new Vector3(0, 1, 0).applyMatrix4(eulerMatrix([90, 0, 90]));
    assert.ok(y.distanceTo(new Vector3(0, 0, 1)) < 1e-9, y.toArray().join());
  });

  it('keeps every bone whole and every joint joined, through every clip', () => {
    for (const clip of clips) {
      for (const p of shares) {
        poser.solve(clip, poseAt(clip, p));
        rigBones.forEach((b, i) => {
          const m = poser.posed[i];
          assert.ok(m.elements.every(Number.isFinite), `${clip.id} ${b.name} at ${p}`);
          near(m.determinant(), 1, 1e-6, `${clip.id} ${b.name} det`);
          for (const [u, v] of [[0, 1], [1, 2], [0, 2]]) near(column(m, u).dot(column(m, v)), 0, 1e-6, `${clip.id} ${b.name} square`);
          if (b.connect) near(head(i).distanceTo(tail(poser.parent[i])), 0, 1e-6, `${clip.id} ${b.name} joined at ${p}`);
        });
      }
    }
  });

  it('puts the feet where the clip says, flat, and the hands round their handles', () => {
    for (const clip of clips) {
      for (const p of shares) {
        const pose = poseAt(clip, p);
        poser.solve(clip, pose);
        near(poser.short[0] + poser.short[1], 0, 1e-6, `${clip.id} feet reach at ${p}`);
        for (const [s, k] of [['L', 1], ['R', -1]] as const) {
          // Each side's own ankle where it has one, as the solver reads it.
          const ankle = (s === 'R' && pose.ankleR) || pose.ankle;
          if (!ankle || !pose.knee) continue;
          const foot = bone(`foot.${s}`);
          const want = new Vector3(ankle[0] * k, ankle[1], ankle[2]);
          if (clip.arc) {
            // On a machine's arc: as far round as the pose says, as far out as the first pose.
            const [, py, pz] = clip.arc;
            const first = (s === 'R' && clip.poses[0].ankleR) || clip.poses[0].ankle!;
            const radius = Math.hypot(first[1] - py, first[2] - pz);
            const out = Math.hypot(want.y - py, want.z - pz);
            want.set(want.x, py + ((want.y - py) / out) * radius, pz + ((want.z - pz) / out) * radius);
          }
          assert.ok(head(foot).distanceTo(want) < 1e-6, `${clip.id} ${s} ankle`);
          const heel = (s === 'R' ? pose.heelR : undefined) ?? pose.heel;
          if (!heel) near(column(poser.posed[foot], 1).dot(column(poser.rest[foot], 1)), 1, 1e-9, `${clip.id} foot flat`);
        }
        heldProps(clip).forEach(({ at: h }) => {
          const handle = poser.held[h];
          const sides = (clip.held === 'barbell' ? (['L', 'R'] as const) : ([h === 0 ? 'L' : 'R'] as const)).filter(
            (s) => poser.gripped[s === 'L' ? 0 : 1],
          );
          for (const s of sides) {
            const x = clip.held === 'barbell' ? (clip.grip?.width ?? 0) * (s === 'L' ? 1 : -1) : 0;
            // In the handle's own space: round it within a millimetre, along it within a centimetre, as a hand slides on a bar.
            const at = gripPoint(bone(`hand.${s}`)).applyMatrix4(handle.clone().invert());
            assert.ok(Math.hypot(at.y, at.z) < 1e-3, `${clip.id} ${s} hand round the handle at ${p}`);
            assert.ok(Math.abs(at.x - x) < 0.01, `${clip.id} ${s} hand along the handle at ${p}: ${at.x}`);
          }
        });
      }
    }
  });

  it('keeps every hand that holds something on it, all through every rep', () => {
    for (const clip of clips) {
      if (!clip.held || !clip.grip) continue;
      for (let n = 0; n <= 10; n++) {
        poser.solve(clip, poseAt(clip, n / 10));
        const expected = clip.oneHand ? [clip.oneHand === 'L', clip.oneHand === 'R'] : [true, true];
        const pose = poseAt(clip, n / 10);
        // A hand planted on a surface instead of holding is fine.
        const planted = [!!pose.plant, !!(pose.plantR ?? pose.plant)];
        expected.forEach((holds, i) => {
          if (holds && !planted[i]) assert.ok(poser.gripped[i], `${clip.id}: the ${i ? 'right' : 'left'} hand lets go at ${n / 10}`);
        });
      }
    }
  });

  it('bends knees forward, towards their pole, in a squat', () => {
    const squat = clips.find((c) => c.id === 'squat')!;
    poser.solve(squat, poseAt(squat, 1));
    const hip = head(bone('thigh.L'));
    const knee = head(bone('shin.L'));
    const ankle = head(bone('foot.L'));
    const line = ankle.clone().sub(hip).normalize();
    const out = knee.clone().sub(hip);
    out.addScaledVector(line, -out.dot(line));
    assert.ok(out.y < -0.1, `the knee sits ${out.y} m forward of hip to ankle`);
    // The kneecap faces where the knee goes.
    assert.ok(column(poser.posed[bone('shin.L')], 2).y < -0.5);
  });

  it('straightens an arm that can’t reach, and brings the bar to the hands', () => {
    const far: Clip = { ...clips[0], id: 'far', poses: [{ ...clips[0].poses[0], bar: [0, 0.45, 3] }] };
    const miss = poser.solve(far, poseAt(far, 0));
    assert.ok(miss > 0.5, `${miss}`);
    const upper = column(poser.posed[bone('upper_arm.L')], 1);
    near(upper.dot(column(poser.posed[bone('forearm.L')], 1)), 1, 1e-9, 'straight');
    const at = gripPoint(bone('hand.L')).applyMatrix4(poser.held[0].clone().invert());
    // Round the bar; straight arms pointing far off may slide along it.
    assert.ok(Math.hypot(at.y, at.z) < 1e-3 && Math.abs(at.x - 0.3) < 0.1, at.toArray().join());
  });

  it('loops a rep: holds, then the move, the far end, and back', () => {
    for (const clip of clips) {
      const total = repSeconds(clip);
      assert.equal(phase(clip, 0).p, 0);
      near(phase(clip, total - 1e-6).p, 0, 1e-6, `${clip.id} ends where it starts`);
      const far = phase(clip, (clip.holds?.[0] ?? 0.3) + clip.tempo[0] + 0.01);
      assert.ok(far.p === 1 && far.farEnd, clip.id);
      assert.equal(phase(clip, 0.1).p, phase(clip, total + 0.1).p);
    }
  });

  it('takes a share a hair outside the rep, as easing can give', () => {
    for (const clip of clips) {
      assert.deepEqual(poseAt(clip, -1e-16), poseAt(clip, 0));
      assert.deepEqual(poseAt(clip, 1 + 1e-16), poseAt(clip, 1));
    }
    // Every moment of every rep, at 60 frames a second.
    for (const clip of clips) {
      for (let f = 0; f < repSeconds(clip) * 60; f++) poser.solve(clip, poseAt(clip, phase(clip, f / 60).p));
    }
  });

  it('carries each pose on into the next', () => {
    const squat = clips.find((c) => c.id === 'squat')!;
    const bottom = poseAt(squat, 1);
    assert.deepEqual(bottom.ankle, [0.11, 0.03, 0.077]);
    assert.deepEqual(bottom.pelvisLoc, [0, -0.45, -0.2]);
    assert.deepEqual(poseAt(squat, 0.5).pelvisLoc, [0, -0.225, -0.1]);
  });

  it('keeps each clip a few hundred bytes of code', () => {
    for (const clip of clips) assert.ok(JSON.stringify(clip).length < 1500, `${clip.id}: ${JSON.stringify(clip).length}`);
  });
});
