import { Matrix4, Vector3 } from 'three';

import rigFile from '../../../assets/body/rig.json';

import type { Clip, Pose, Vec3 } from './clips';
import { poseAt } from './clips';
import { props } from './props';

/**
 * Turns a clip's pose into the whole body, each frame: the spine by its turns (forward kinematics),
 * each arm and leg by closed-form two-bone inverse kinematics to where its hand or foot must be, the
 * hands set round the handle, the feet flat. All in Blender's space, as the clips and the rig are.
 */

export type RigBone = { name: string; head: number[]; tail: number[]; parent: string | null; connect: boolean; z: number[] };

export const rigBones = rigFile.bones as RigBone[];
export const BONE_COUNT = rigBones.length;
const indexOf = new Map(rigBones.map((bone, i) => [bone.name, i]));
const bone = (name: string) => {
  const i = indexOf.get(name);
  if (i === undefined) throw new Error(`No bone ${name}`);
  return i;
};

const DEG = Math.PI / 180;
/** The palm closes round a handle this far along the hand from the wrist, and this far in front of it. */
const PALM_ALONG = 0.08;
const PALM_IN = 0.022;
/** Degrees the fingers, their tips and the thumb close round a handle. */
const HELD_CURL: Vec3 = [80, 95, 35];
const STANDING: Vec3 = [0, 0, 0.907];
const SIDES = [
  ['L', 1],
  ['R', -1],
] as const;

/** A bone's frame at rest: at its head, Y along it, Z where the rig file's `z` points, X = Y × Z. */
export function restFrame(b: RigBone, out = new Matrix4()) {
  const head = new Vector3().fromArray(b.head);
  const y = new Vector3().fromArray(b.tail).sub(head).normalize();
  const z = new Vector3().fromArray(b.z);
  z.addScaledVector(y, -z.dot(y)).normalize();
  const x = new Vector3().crossVectors(y, z);
  return out.makeBasis(x, y, z).setPosition(head);
}

const turnX = new Matrix4();
const turnY = new Matrix4();
const turnZ = new Matrix4();

/** Blender's XYZ Euler, in degrees: X turns first, then Y, then Z. */
export function eulerMatrix(degrees: Vec3, out = new Matrix4()) {
  turnX.makeRotationX(degrees[0] * DEG);
  turnY.makeRotationY(degrees[1] * DEG);
  turnZ.makeRotationZ(degrees[2] * DEG);
  return out.multiplyMatrices(turnZ, turnY).multiply(turnX);
}

/** Mirrors across the body's middle, X to -X. */
const MIRROR = new Matrix4().makeScale(-1, 1, 1);

export type Poser = ReturnType<typeof createPoser>;

/** A solver with its own matrices, reused frame after frame. */
export function createPoser() {
  const rest = rigBones.map((b) => restFrame(b));
  const restInverse = rest.map((m) => m.clone().invert());
  const parent = rigBones.map((b) => (b.parent ? bone(b.parent) : -1));
  // Where each bone sits on its parent: the parent's rest frame to its own.
  const offset = rigBones.map((_, i) => (parent[i] < 0 ? rest[i].clone() : restInverse[parent[i]].clone().multiply(rest[i])));
  const lengths = rigBones.map((b) => Math.hypot(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]));
  const restFoot = rigBones.map((_, i) => new Matrix4().extractRotation(rest[i]));

  /** Each bone's posed frame in the world. */
  const posed = rigBones.map(() => new Matrix4());
  /** Each held thing's place in the world: the barbell, or the left then the right dumbbell. */
  const held = [new Matrix4(), new Matrix4()];
  /** How far each limb fell short in the last pose, in metres: left leg, right leg, left arm, right arm. */
  const short = [0, 0, 0, 0];
  const root = new Matrix4();
  const local = new Matrix4();
  const spare = new Matrix4();
  const from = new Vector3();
  const target = new Vector3();
  const pole = new Vector3();
  const dir = new Vector3();
  const bend = new Vector3();
  const hinge = new Vector3();
  const joint = new Vector3();
  const tip = new Vector3();
  const y = new Vector3();
  const z = new Vector3();
  const along = new Vector3();
  const thumb = new Vector3();
  const across = new Vector3();
  const palm = new Vector3();
  const point = new Vector3();
  /** Where each hand ended up against where it reached for: left, right. */
  const slip = [new Vector3(), new Vector3()];

  /** Puts bone `i` on its parent as the parent is now, turned by `turn` about its head. */
  function place(i: number, turn?: Matrix4) {
    posed[i].multiplyMatrices(parent[i] < 0 ? root : posed[parent[i]], offset[i]);
    if (turn) posed[i].multiply(turn);
  }

  /** Where bone `i` starts as its parent is now, before it turns itself. */
  function start(i: number, out: Vector3) {
    spare.multiplyMatrices(posed[parent[i]], offset[i]);
    return out.setFromMatrixPosition(spare);
  }

  /**
   * Two bones from `from` reaching for `target`, their joint bent towards `pole`, by the law of cosines.
   * Out of reach, they point straight at it. Returns how far the end falls short, in metres.
   */
  function reach(upper: number, lower: number) {
    const a = lengths[upper];
    const b = lengths[lower];
    dir.subVectors(target, from);
    let distance = dir.length();
    if (distance < 1e-9) {
      dir.set(0, 0, -1);
      distance = 1e-9;
    } else dir.divideScalar(distance);
    bend.subVectors(pole, from);
    bend.addScaledVector(dir, -bend.dot(dir));
    if (bend.lengthSq() < 1e-12) bend.set(0, 1, 0).addScaledVector(dir, -dir.y);
    if (bend.lengthSq() < 1e-12) bend.set(1, 0, 0).addScaledVector(dir, -dir.x);
    bend.normalize();
    hinge.crossVectors(dir, bend).normalize();

    let miss = 0;
    if (distance >= a + b) {
      miss = distance - a - b;
      joint.copy(from).addScaledVector(dir, a);
      tip.copy(from).addScaledVector(dir, a + b);
    } else {
      const d = Math.max(distance, Math.abs(a - b) + 1e-6);
      miss = d - distance;
      const cos = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
      const sin = Math.sqrt(1 - cos * cos);
      joint.copy(from).addScaledVector(dir, a * cos).addScaledVector(bend, a * sin);
      tip.copy(from).addScaledVector(dir, d);
    }
    // Both bones hinge about one axis, each with its Z towards the way the joint bends.
    y.subVectors(joint, from).normalize();
    z.crossVectors(hinge, y);
    posed[upper].makeBasis(hinge, y, z).setPosition(from);
    y.subVectors(tip, joint).normalize();
    z.crossVectors(hinge, y);
    posed[lower].makeBasis(hinge, y, z).setPosition(joint);
    return miss;
  }

  /**
   * The hand round a handle: `handle` is the held thing's place, `x` how far along its X the hand
   * holds, `angle` the way the hand points round it, `thumbSign` the way its thumb runs along it.
   * Sets `target` to the wrist and returns the hand's frame in `out`.
   */
  function gripFrame(handle: Matrix4, x: number, angle: number, thumbSign: number, left: boolean, out: Matrix4) {
    point.set(x, 0, 0).applyMatrix4(handle);
    const a = angle * DEG;
    along.set(0, Math.cos(a), Math.sin(a)).transformDirection(handle);
    thumb.set(thumbSign, 0, 0).transformDirection(handle);
    thumb.addScaledVector(along, -thumb.dot(along)).normalize();
    across.copy(thumb).multiplyScalar(left ? -1 : 1);
    palm.crossVectors(across, along).normalize();
    target.copy(point).addScaledVector(along, -PALM_ALONG).addScaledVector(palm, -PALM_IN);
    return out.makeBasis(across, along, palm);
  }

  /** Sets every bone, and the held things, for one pose of a clip. Returns how far the hands and feet fall short. */
  function solve(clip: Clip, pose: Pose) {
    root.makeTranslation(...(clip.rootAt ?? STANDING));
    if (clip.rootTurn) root.multiply(eulerMatrix(clip.rootTurn, local));

    local.makeTranslation(...(pose.pelvisLoc ?? [0, 0, 0])).multiply(eulerMatrix(pose.pelvisRot ?? [0, 0, 0], spare));
    place(bone('pelvis'), local);
    place(bone('spine'), eulerMatrix(pose.spineRot ?? [0, 0, 0], local));
    place(bone('chest'), eulerMatrix(pose.chestRot ?? [0, 0, 0], local));
    place(bone('neck'), eulerMatrix(pose.neckRot ?? [0, 0, 0], local));
    place(bone('head'), eulerMatrix(pose.headRot ?? [0, 0, 0], local));

    let miss = 0;
    short.fill(0);
    for (const [s, k] of SIDES) {
      place(bone(`clavicle.${s}`));
      const thigh = bone(`thigh.${s}`);
      const shin = bone(`shin.${s}`);
      const foot = bone(`foot.${s}`);
      if (pose.ankle && pose.knee) {
        start(thigh, from);
        target.set(pose.ankle[0] * k, pose.ankle[1], pose.ankle[2]);
        pole.set(pose.knee[0] * k, pose.knee[1], pose.knee[2]);
        short[k > 0 ? 0 : 1] = reach(thigh, shin);
        miss = Math.max(miss, short[k > 0 ? 0 : 1]);
        // Flat on the floor however the body lies, tipped by `heel`.
        posed[foot].copy(restFoot[foot]);
        if (pose.heel) posed[foot].premultiply(eulerMatrix([pose.heel, 0, 0], local));
        posed[foot].setPosition(tip);
      } else {
        place(thigh);
        place(shin);
        place(foot);
      }
    }

    if (clip.held === 'barbell') {
      if (clip.barOn) {
        point.set(...clip.barOn).applyMatrix4(posed[bone('chest')]);
        held[0].makeTranslation(point.x, point.y, point.z);
      } else {
        held[0].makeTranslation(...(pose.bar ?? [0, 0, 0])).multiply(eulerMatrix(pose.barRot ?? [0, 0, 0], local));
      }
    } else if (clip.held === 'dumbbells') {
      held[0].makeTranslation(...(pose.db ?? [0, 0, 0])).multiply(eulerMatrix(pose.dbRot ?? [0, 0, 0], local));
      held[1].multiplyMatrices(MIRROR, held[0]).multiply(MIRROR);
    }

    const curl = clip.held ? (clip.curl ?? HELD_CURL) : ([0, 0, 0] as Vec3);
    for (const [s, k] of SIDES) {
      const upper = bone(`upper_arm.${s}`);
      const fore = bone(`forearm.${s}`);
      const hand = bone(`hand.${s}`);
      if (clip.held && clip.grip && pose.elbow && pose.gripAngle !== undefined) {
        const handle = clip.held === 'barbell' ? held[0] : held[s === 'L' ? 0 : 1];
        const x = clip.held === 'barbell' ? (clip.grip.width ?? 0) * k : 0;
        gripFrame(handle, x, pose.gripAngle, clip.grip.thumb * k, s === 'L', posed[hand]);
        start(upper, from);
        pole.set(pose.elbow[0] * k, pose.elbow[1], pose.elbow[2]);
        short[k > 0 ? 2 : 3] = reach(upper, fore);
        miss = Math.max(miss, short[k > 0 ? 2 : 3]);
        slip[k > 0 ? 0 : 1].subVectors(tip, target);
        posed[hand].setPosition(tip);
      } else {
        place(upper);
        place(fore);
        place(hand);
      }
      place(bone(`fingers.${s}`), local.makeRotationX(curl[0] * DEG));
      place(bone(`fingertips.${s}`), local.makeRotationX(curl[1] * DEG));
      place(bone(`thumb.${s}`), local.makeRotationX(curl[2] * DEG));
    }
    // What's out of reach comes to the hands, as a bar hangs from straight arms; one on the back stays put.
    if (clip.held && clip.grip && pose.elbow && pose.gripAngle !== undefined && !clip.barOn) {
      if (clip.held === 'barbell') {
        point.addVectors(slip[0], slip[1]).multiplyScalar(0.5);
        held[0].premultiply(local.makeTranslation(point.x, point.y, point.z));
      } else {
        held[0].premultiply(local.makeTranslation(slip[0].x, slip[0].y, slip[0].z));
        held[1].premultiply(local.makeTranslation(slip[1].x, slip[1].y, slip[1].z));
      }
    }
    return miss;
  }

  return {
    posed,
    held,
    short,
    rest,
    restInverse,
    lengths,
    parent,
    offset,
    solve,
    /** Bone `i`'s skin transform: from where the model stores it to where it is now. */
    skin(i: number, out: Matrix4) {
      return out.multiplyMatrices(posed[i], restInverse[i]);
    },
  };
}

/** The bench or other fixed equipment of a clip, each with its place. */
export function fixedProps(clip: Clip) {
  return clip.bench ? [{ prop: 'bench' as const, matrix: new Matrix4().makeTranslation(...clip.bench) }] : [];
}

/** What the clip holds, one entry per held thing, in the order `solve` places them. */
export function heldProps(clip: Clip) {
  return clip.held === 'barbell' ? (['barbell'] as const) : clip.held === 'dumbbells' ? (['dumbbell', 'dumbbell'] as const) : [];
}

/** Every point the body and its bench reach over the rep, from `samples` poses: for framing a camera. */
export function clipBounds(clip: Clip, poser = createPoser(), samples = 12) {
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  const p = new Vector3();
  for (let n = 0; n <= samples; n++) {
    poser.solve(clip, poseAt(clip, n / samples));
    poser.posed.forEach((m, i) => {
      low.min(p.setFromMatrixPosition(m));
      high.max(p);
      low.min(p.set(0, poser.lengths[i], 0).applyMatrix4(m));
      high.max(p);
    });
  }
  for (const { prop, matrix } of fixedProps(clip)) {
    for (const part of props[prop]) {
      low.min(p.set(...part.at).applyMatrix4(matrix));
      high.max(p);
    }
  }
  return { low, high };
}
