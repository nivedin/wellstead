/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PerspectiveCamera, Vector3 } from 'three';

import { shootOf } from '@/components/one/studio/shoot';
import { exerciseLibrary } from '@/db/exercise-library';
import { exerciseClip } from '@/lib/exercise-clips';

import { repSeconds } from '../motion/clips';
import { bandShift, directionOf } from '../motion/framing';
import { BAND, createPace, FOV, LEVELS, liveReach, orbitFrom, orbitsOf, stepAt } from './live';

/** One exercise for each clip. */
const lifts = [
  ...new Map(
    exerciseLibrary.flatMap((e) => (exerciseClip(e.name) ? [[exerciseClip(e.name)!.id, e] as const] : [])),
  ).values(),
].map((e) => ({
  name: e.name,
  shoot: shootOf(e)!,
}));
/** The widest phone's picture and the narrowest's. */
const SHAPES = [430 / 530, 320 / 498];

describe('orbitsOf', () => {
  it('keeps all of every lifter clear of the edges, however far they are turned', () => {
    assert.ok(lifts.length > 50);
    const framed = { target: new Vector3(), distance: 0 };
    for (const aspect of SHAPES)
      for (const { name, shoot } of lifts) {
        const { clip, poser, place } = shoot;
        const reach = liveReach(clip, poser, place, { samples: 12 });
        // Framed by fewer moments of the rep than are looked at here.
        for (const [id, { yaw, framing }] of orbitsOf(clip, liveReach(clip, poser, place), aspect))
          for (let step = 0; step < 16; step++) {
            const turn = yaw + (step / 16) * Math.PI * 2;
            framing.at(turn, framed);
            const camera = new PerspectiveCamera(FOV, aspect, 0.05, 50);
            camera.setViewOffset(1000, 1000, 0, 1000 * bandShift(BAND), 1000, 1000);
            camera.position.copy(framed.target).addScaledVector(directionOf(turn, framing.pitch), framed.distance);
            camera.lookAt(framed.target);
            camera.updateMatrixWorld();
            camera.updateProjectionMatrix();
            for (const { at } of reach) {
              const { x, y } = at.clone().project(camera);
              const what = `${name} ${id} turned ${step}: (${x.toFixed(3)}, ${y.toFixed(3)})`;
              assert.ok(Math.abs(x) <= 1 - 2 * BAND.side + 0.01, `${what} off the side`);
              assert.ok(y <= 1 - 2 * BAND.top + 0.01 && y >= -1 + 2 * BAND.bottom - 0.01, `${what} cut off`);
            }
          }
      }
  });
});

describe('orbitFrom', () => {
  it('comes nearer for the upper body alone, with their head still in the picture', () => {
    for (const { name, shoot } of lifts) {
      const { clip, poser, place } = shoot;
      const [all, upper] = [false, true].map((upper) => {
        const reach = liveReach(clip, poser, place, { upper });
        const framed = { target: new Vector3(), distance: 0 };
        const { yaw, framing } = orbitFrom([1, -1.6, 0.3], reach, 300 / 344, { top: 0.03, bottom: 0.06, side: 0.03 });
        framing.at(yaw, framed);
        return { far: framed.distance, top: Math.max(...reach.map(({ at }) => at.y)) };
      });
      assert.ok(upper.far <= all.far + 1e-6, `${name}: ${upper.far} from ${all.far}`);
      // Hanging from a bar or lying down, their legs may be the highest of them.
      if (name === 'Bicep Curl (Dumbbell)' || name === 'Pull-Up') {
        assert.ok(upper.far < 0.85 * all.far, `${name}: ${upper.far} from ${all.far}`);
        assert.equal(upper.top, all.top, name);
      }
    }
  });
});

describe('stepAt', () => {
  it('goes through the three steps once in every rep, each lit long enough to be seen', () => {
    for (const { name, shoot } of lifts) {
      const { clip } = shoot;
      if (clip.poses.length === 1) continue;
      const all = repSeconds(clip);
      const lit = [0, 0, 0];
      const order: number[] = [];
      for (let t = 0; t < all; t += 0.01) {
        const step = stepAt(clip, t);
        lit[step] += 0.01;
        if (order.at(-1) !== step) order.push(step);
      }
      assert.deepEqual(order, [0, 1, 2, 0], name);
      assert.equal(stepAt(clip, 0), stepAt(clip, all), name);
      lit.forEach((seconds, i) => assert.ok(seconds > 0.35, `${name}: step ${i + 1} for ${seconds.toFixed(2)} s`));
    }
  });

  it('has the third at the top of a deadlift, and on the way up of a bench press', () => {
    const [deadlift, bench] = ['Deadlift (Barbell)', 'Bench Press (Barbell)'].map((name) => exerciseClip(name)!);
    const top = (clip: typeof deadlift) => (clip.holds?.[0] ?? 0.3) + clip.tempo[0] + 0.02;
    assert.equal(stepAt(deadlift, top(deadlift)), 2);
    assert.equal(stepAt(deadlift, repSeconds(deadlift) - 0.7), 0);
    assert.equal(stepAt(bench, top(bench)), 1);
    assert.equal(stepAt(bench, repSeconds(bench) - 0.5), 2);
  });
});

describe('createPace', () => {
  const run = (ms: (i: number) => number, frames: number, fps: number) => {
    const pace = createPace();
    let said = 0;
    for (let i = 0; i < frames; i++) if (pace.late(ms(i), fps)) said += 1;
    return said;
  };

  it('leaves a phone that keeps up alone, with a frame lost now and then', () => {
    assert.equal(
      run(() => 16.7, 2000, 60),
      0,
    );
    assert.equal(
      run((i) => (i % 5 === 0 ? 33.4 : 16.7), 2000, 60),
      0,
    );
    assert.equal(
      run(() => 33.4, 2000, 30),
      0,
    );
  });

  it('says so of one that never does, within a second or so', () => {
    assert.equal(
      run(() => 33.4, 45, 60),
      1,
    );
    assert.equal(
      run(() => 60, 45, 30),
      1,
    );
  });

  it("doesn't count the first frames, which are slow on any phone", () => {
    assert.equal(
      run((i) => (i < 12 ? 120 : 16.7), 400, 60),
      0,
    );
  });

  it('has something less to ask of each slower phone', () => {
    LEVELS.slice(1).forEach((level, i) => {
      const before = LEVELS[i];
      assert.ok(level.fps * level.taps * level.fine ** 2 < before.fps * before.taps * before.fine ** 2);
    });
  });
});
