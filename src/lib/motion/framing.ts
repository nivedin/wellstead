import { Matrix4, Vector3 } from 'three';

import rigFile from '../../../assets/body/rig.json';

import { poseAt, type Clip } from './clips';
import { props, type PropName } from './props';
import { createPoser, fixedProps, heldProps, partMatrix, rigBones } from './solver';

/** A point something reaches, and how far round it that thing goes. */
export type Ball = { at: Vector3; r: number };

/** How much of a view to keep clear on each side, as a share of its height (top, bottom) or width (side). */
export type Band = { top: number; bottom: number; side: number };

const bodyRadius = rigFile.radius as Record<string, number>;

const piece = new Matrix4();

function addProp(balls: Ball[], name: PropName, place: Matrix4) {
  for (const part of props[name]) {
    piece.multiplyMatrices(place, partMatrix(part));
    if (part.kind === 'cylinder') {
      const [r, length] = part.size;
      for (const end of [-1, 1]) balls.push({ at: new Vector3((end * length) / 2, 0, 0).applyMatrix4(piece), r });
    } else if (part.kind === 'lathe') {
      const r = Math.max(...part.outline.map(([, radius]) => radius));
      const xs = part.outline.map(([x]) => x);
      for (const x of [Math.min(...xs), Math.max(...xs)]) balls.push({ at: new Vector3(x, 0, 0).applyMatrix4(piece), r });
    } else {
      const [sx, sy, sz] = part.size;
      for (const x of [-1, 1]) {
        for (const y of [-1, 1]) {
          for (const z of [-1, 1]) balls.push({ at: new Vector3((x * sx) / 2, (y * sy) / 2, (z * sz) / 2).applyMatrix4(piece), r: 0 });
        }
      }
    }
  }
}

/**
 * Everything the rep reaches, in Blender's space: each bone's two ends as thick as the body round it, and
 * every piece of equipment, from `samples` poses across the rep.
 */
export function clipReach(clip: Clip, poser = createPoser(), samples = 12): Ball[] {
  const balls: Ball[] = [];
  for (let n = 0; n <= samples; n++) {
    poser.solve(clip, poseAt(clip, n / samples));
    rigBones.forEach((b, i) => {
      const r = bodyRadius[b.name.split('.')[0]] ?? 0.05;
      balls.push({ at: new Vector3().setFromMatrixPosition(poser.posed[i]), r });
      balls.push({ at: new Vector3(0, poser.lengths[i], 0).applyMatrix4(poser.posed[i]), r });
    });
    for (const { prop, at } of heldProps(clip)) addProp(balls, prop, poser.held[at]);
    if (clip.feetProp) addProp(balls, clip.feetProp.prop, poser.feet);
    for (let c = 0; c < poser.cables.count; c++) {
      balls.push({ at: poser.cables[c].from.clone(), r: 0.07 }, { at: poser.cables[c].to.clone(), r: 0.02 });
    }
  }
  for (const { prop, matrix } of fixedProps(clip)) addProp(balls, prop, matrix);
  return balls;
}

/** How far up to shift the picture, as a share of its height, so the band's middle is the picture's. */
export const bandShift = (band: Band) => (band.bottom - band.top) / 2;

/**
 * Where a camera looking from `direction` (from the target towards the camera) sits so that every ball
 * is in view and clear of the band's edges, as close as it can. `fov` is the vertical field of view in
 * degrees and `aspect` width over height; `up` is the world's up. The camera is shifted up by
 * `bandShift`, as `setViewOffset` does.
 */
export function frameView(balls: Ball[], direction: Vector3, fov: number, aspect: number, band: Band, up = new Vector3(0, 1, 0)) {
  const z = direction.clone().normalize();
  const x = new Vector3().crossVectors(up, z).normalize();
  const y = new Vector3().crossVectors(z, x);
  const tanY = Math.tan((fov * Math.PI) / 360) * (1 - band.top - band.bottom);
  const tanX = Math.tan((fov * Math.PI) / 360) * aspect * (1 - 2 * band.side);

  const target = new Vector3();
  for (const b of balls) target.add(b.at);
  target.divideScalar(Math.max(balls.length, 1));
  const v = new Vector3();
  let distance = 0;
  const fit = () => {
    distance = 0;
    for (const b of balls) {
      v.subVectors(b.at, target);
      const depth = v.dot(z);
      distance = Math.max(distance, depth + (Math.abs(v.dot(x)) + b.r) / tanX, depth + (Math.abs(v.dot(y)) + b.r) / tanY, depth + b.r + 0.2);
    }
  };
  // Fit, then move the target to the middle of what's seen and fit again: the reach is lopsided.
  for (let round = 0; round < 4; round++) {
    fit();
    let low = [Infinity, Infinity];
    let high = [-Infinity, -Infinity];
    for (const b of balls) {
      v.subVectors(b.at, target);
      const away = distance - v.dot(z);
      const sx = v.dot(x) / away;
      const sy = v.dot(y) / away;
      const sr = b.r / away;
      low = [Math.min(low[0], sx - sr), Math.min(low[1], sy - sr)];
      high = [Math.max(high[0], sx + sr), Math.max(high[1], sy + sr)];
    }
    target.addScaledVector(x, ((low[0] + high[0]) / 2) * distance).addScaledVector(y, ((low[1] + high[1]) / 2) * distance);
  }
  fit();
  return { target, distance, eye: target.clone().addScaledVector(z, distance) };
}

const TURN = Math.PI * 2;

/** The way from the target to a camera turned `yaw` about the vertical and raised `pitch`, in radians: Y up. */
export const directionOf = (yaw: number, pitch: number, out = new Vector3()) =>
  out.set(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw));

/** A direction's turn about the vertical and its height, in radians. */
export function anglesOf(direction: Vector3) {
  const d = direction.clone().normalize();
  return { yaw: Math.atan2(d.x, d.z), pitch: Math.asin(Math.max(-1, Math.min(1, d.y))) };
}

/** Room added halfway between two fitted turns, where an eased framing could otherwise cut a corner. */
const BETWEEN = 0.04;

/**
 * Framing for a camera circling the reach at one height, as a finger turns it: `steps` fitted turns from
 * `startYaw`, each fitted when first needed, eased between with a little room. `at` gives the target and
 * distance for any turn.
 */
export function orbitFraming(balls: Ball[], startYaw: number, pitch: number, fov: number, aspect: number, band: Band, steps = 24) {
  const fitted: ({ target: Vector3; distance: number } | undefined)[] = Array.from({ length: steps });
  const fit = (k: number) =>
    (fitted[k] ??= frameView(balls, directionOf(startYaw + (k / steps) * TURN, pitch), fov, aspect, band));
  return {
    pitch,
    at(yaw: number, out: { target: Vector3; distance: number }) {
      const turns = ((((yaw - startYaw) / TURN) % 1) + 1) % 1;
      const k = Math.floor(turns * steps) % steps;
      const t = turns * steps - Math.floor(turns * steps);
      const a = fit(k);
      const b = fit((k + 1) % steps);
      out.target.lerpVectors(a.target, b.target, t);
      out.distance = (a.distance + (b.distance - a.distance) * t) * (1 + BETWEEN * 4 * t * (1 - t));
      return out;
    },
  };
}
