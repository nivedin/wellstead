/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Matrix4, PerspectiveCamera, Vector3 } from 'three';

import { clips } from './clips';
import { anglesOf, bandShift, clipReach, directionOf, frameView, orbitFraming } from './framing';

/** Blender's space to the model's, as the app draws it. */
const TO_MODEL = new Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
const FOV = 26;

/** A phone's How-To: 428 × 400 points, the controls along the bottom. */
const screens = [
  { width: 428, height: 400 },
  { width: 375, height: 400 },
];

describe('framing a clip', () => {
  for (const { width, height } of screens) {
    it(`keeps every clip whole and clear of the controls, ${width} wide`, () => {
      const band = { top: 12 / height, bottom: 64 / height, side: 12 / width };
      for (const clip of clips) {
        const balls = clipReach(clip).map((b) => ({ at: b.at.applyMatrix4(TO_MODEL), r: b.r }));
        for (const view of clip.views) {
          const direction = new Vector3(...view.dir).applyMatrix4(TO_MODEL).normalize();
          const { target, eye } = frameView(balls, direction, FOV, width / height, band);
          const camera = new PerspectiveCamera(FOV, width / height, 0.1, 50);
          camera.setViewOffset(width, height, 0, height * bandShift(band), width, height);
          camera.position.copy(eye);
          camera.lookAt(target);
          camera.updateMatrixWorld();
          camera.updateProjectionMatrix();
          let reach = 0;
          for (const b of balls) {
            const p = b.at.clone().project(camera);
            const what = `${clip.id} ${view.id}: (${p.x.toFixed(3)}, ${p.y.toFixed(3)})`;
            assert.ok(Math.abs(p.x) <= 1 - 2 * band.side + 1e-6, `${what} off the side`);
            assert.ok(p.y <= 1 - 2 * band.top + 1e-6, `${what} cut off at the top`);
            assert.ok(p.y >= -1 + 2 * band.bottom - 1e-6, `${what} under the controls`);
            reach = Math.max(reach, Math.abs(p.x) / (1 - 2 * band.side), (p.y + 1 - 2 * band.bottom) / (2 - 2 * band.top - 2 * band.bottom));
          }
          // Snug: something comes close to an edge of the band.
          assert.ok(reach > 0.8, `${clip.id} ${view.id} fills only ${reach}`);
        }
      }
    });
  }

  it('keeps every clip whole however far a finger turns it, at each view\'s height', () => {
    const width = 428;
    const height = 400;
    const band = { top: 12 / height, bottom: 64 / height, side: 12 / width };
    const framed = { target: new Vector3(), distance: 0 };
    for (const clip of clips) {
      const balls = clipReach(clip).map((b) => ({ at: b.at.applyMatrix4(TO_MODEL), r: b.r }));
      for (const view of clip.views) {
        const { yaw, pitch } = anglesOf(new Vector3(...view.dir).applyMatrix4(TO_MODEL));
        const orbit = orbitFraming(balls, yaw, pitch, FOV, width / height, band);
        // Turned exactly to the view, it's the view's own framing.
        orbit.at(yaw, framed);
        const own = frameView(balls, directionOf(yaw, pitch), FOV, width / height, band);
        assert.ok(Math.abs(framed.distance - own.distance) < 1e-9 && framed.target.distanceTo(own.target) < 1e-9, `${clip.id} ${view.id}`);
        // Halfway between each pair of fitted turns, where easing between them could cut a corner, and
        // on every eighth of them.
        for (let step = 0; step < 48; step++) {
          const turn = yaw + ((step + (step % 2 ? 0.5 : 0)) / 48) * Math.PI * 2;
          orbit.at(turn, framed);
          const camera = new PerspectiveCamera(FOV, width / height, 0.1, 50);
          camera.setViewOffset(width, height, 0, height * bandShift(band), width, height);
          camera.position.copy(framed.target).addScaledVector(directionOf(turn, pitch), framed.distance);
          camera.lookAt(framed.target);
          camera.updateMatrixWorld();
          camera.updateProjectionMatrix();
          for (const b of balls) {
            const p = b.at.clone().project(camera);
            const what = `${clip.id} ${view.id} turned ${(((turn - yaw) * 180) / Math.PI).toFixed(1)}°: (${p.x.toFixed(3)}, ${p.y.toFixed(3)})`;
            assert.ok(Math.abs(p.x) <= 1 - 2 * band.side + 1e-6, `${what} off the side`);
            assert.ok(p.y <= 1 - 2 * band.top + 1e-6 && p.y >= -1 + 2 * band.bottom - 1e-6, `${what} cut off`);
          }
        }
      }
    }
  });
});
