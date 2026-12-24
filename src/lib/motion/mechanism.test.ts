/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Matrix4, Vector3 } from 'three';

import { clips, poseAt } from './clips';
import { createMechanism, movingMatrix, pulleyAxle } from './mechanism';
import { props } from './props';
import { createPoser, fixedProps, rigBones } from './solver';

const machines = clips.filter((c) => fixedProps(c).some((f) => props[f.prop].some((p) => p.moves)));
const frames = Array.from({ length: 241 }, (_, i) => i / 240);
const bone = (name: string) => rigBones.findIndex((b) => b.name === name);

describe('machines in motion', () => {
  it('has machines to test', () => {
    assert.ok(machines.length >= 10, `${machines.length} machines`);
  });

  it('rests every stack at the easy end of the rep and lifts it with the work', () => {
    for (const clip of machines) {
      const poser = createPoser();
      const mechanism = createMechanism(clip, poser);
      const rest = clip.concentric === 'first' ? 0 : 1;
      let most = 0;
      for (const p of frames) {
        poser.solve(clip, poseAt(clip, p));
        mechanism.update();
        mechanism.lifts.forEach((lift, n) => {
          assert.ok(lift >= 0 && lift <= 0.7, `${clip.id} lift ${lift} at ${p}`);
          if (p === rest) assert.ok(lift < 1e-6, `${clip.id} stack ${n} rests at ${p}`);
          most = Math.max(most, lift);
        });
      }
      assert.ok(most > 0.1, `${clip.id} stack rises ${most}`);
    }
  });

  it('moves every stack and arm smoothly, never jumping between frames', () => {
    for (const clip of machines) {
      const poser = createPoser();
      const mechanism = createMechanism(clip, poser);
      let lifts: number[] | null = null;
      let turns: number[] | null = null;
      for (const p of frames) {
        poser.solve(clip, poseAt(clip, p));
        mechanism.update();
        if (lifts && turns) {
          mechanism.lifts.forEach((lift, n) => assert.ok(Math.abs(lift - lifts![n]) < 0.01, `${clip.id} lift jumps at ${p}`));
          mechanism.turns.forEach((turn, n) => assert.ok(Math.abs(turn - turns![n]) < 0.03, `${clip.id} arm jumps at ${p}`));
        }
        lifts = [...mechanism.lifts];
        turns = [...mechanism.turns];
      }
    }
  });

  it('keeps the knee on the pivot and the arm on the roller, all through the rep', () => {
    for (const clip of clips.filter((c) => c.arc)) {
      const poser = createPoser();
      const mechanism = createMechanism(clip, poser);
      const [, py, pz] = clip.arc!;
      const n = mechanism.fixed.findIndex((f) => props[f.prop].some((p) => p.moves === 'arm'));
      const arm = props[mechanism.fixed[n].prop].filter((p) => p.moves === 'arm');
      // The arm's far hub, where the roller's axle meets it.
      const end = new Vector3(...arm[arm.length - 1].at);
      const pivot = new Vector3(...clip.arc!);
      const knee = new Vector3();
      const hub = new Vector3();
      const axle = new Vector3();
      for (const p of frames) {
        poser.solve(clip, poseAt(clip, p));
        mechanism.update();
        knee.setFromMatrixPosition(poser.posed[bone('shin.L')]);
        assert.ok(Math.hypot(knee.y - py, knee.z - pz) < 0.01, `${clip.id} knee on the pivot at ${p}`);
        hub.copy(end).applyMatrix4(movingMatrix('arm', 0, mechanism.turns[n], pivot)).applyMatrix4(mechanism.fixed[n].matrix);
        axle.set(0.3, 0, 0).applyMatrix4(poser.feet);
        assert.ok(Math.hypot(hub.y - axle.y, hub.z - axle.z) < 0.002, `${clip.id} arm on the roller at ${p}`);
      }
    }
  });

  it('runs the Smith bar straight up and down its rails', () => {
    const clip = clips.find((c) => c.id === 'smith_squat')!;
    const rails = new Vector3().setFromMatrixPosition(fixedProps(clip)[0].matrix);
    const poser = createPoser();
    for (const p of frames) {
      poser.solve(clip, poseAt(clip, p));
      const bar = new Vector3().setFromMatrixPosition(poser.held[0]);
      assert.ok(Math.abs(bar.y - rails.y) < 0.002 && Math.abs(bar.x) < 1e-6, `bar on the rails at ${p}: ${bar.y}`);
    }
  });

  it('raises a stack straight up and turns an arm about its pivot', () => {
    const pivot = new Vector3(0, 1, 2);
    assert.deepEqual(new Vector3(1, 2, 3).applyMatrix4(movingMatrix('stack', 0.4, 0, pivot)).toArray(), [1, 2, 3.4]);
    const moved = pivot.clone().applyMatrix4(movingMatrix('arm', 0, 1.2, pivot, new Matrix4()));
    assert.ok(moved.distanceTo(pivot) < 1e-9);
  });

  it('faces each pulley along its cable, its axle level', () => {
    const along = pulleyAxle(new Vector3(0, 0, 2), new Vector3(-1, 0, 1));
    assert.ok(Math.abs(along.z) < 1e-9 && Math.abs(along.x) < 1e-9, `${along.toArray()}`);
    assert.deepEqual(pulleyAxle(new Vector3(0, 0, 2), new Vector3(0, 0.05, 1)).toArray(), [1, 0, 0]);
  });
});
