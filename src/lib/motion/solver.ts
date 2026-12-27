import { Matrix4, Vector3 } from 'three';

import rigFile from '../../../assets/body/rig.json';

import { poseAt, type Clip, type Pose, type Vec3 } from './pose';
import { props, type PropName } from './props';

/**
 * Turns a clip's pose into the whole body, each frame: the spine by its turns (forward kinematics),
 * each arm and leg by closed-form two-bone inverse kinematics to where its hand or foot must be, or by
 * its own turns when it reaches for nothing; the hands round a handle or flat on a surface, the feet
 * flat. All in Blender's space, as the clips and the rig are.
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
/** A flat hand's palm middle is this far along it from the wrist, and the wrist this high off the surface. */
const PALM_MIDDLE = 0.05;
const WRIST_UP = 0.03;
/** Degrees the fingers, their tips and the thumb close round a handle, lie flat, or hang loose. */
const HELD_CURL: Vec3 = [80, 95, 35];
const FLAT: Vec3 = [0, 0, 0];
const LOOSE_CURL: Vec3 = [15, 20, 8];
const STANDING: Vec3 = [0, 0, 0.907];
const ZERO: Vec3 = [0, 0, 0];
const SIDES = [
  ['L', 1],
  ['R', -1],
] as const;
/** A rope's ends meet this far from the handles, towards the pulley. */
const ROPE_REACH = 0.14;
/** A D-handle's ring is this far from its grip. */
const HANDLE_RING = 0.105;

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
/** A left-side turn as the right makes it. */
const mirrorTurn = ([x, y, z]: Vec3): Vec3 => [x, -y, -z];

/** A pose's value for one side: the right's own when it has one. Both are written as if for the left. */
function sided<K extends keyof Pose>(pose: Pose, key: K, s: 'L' | 'R'): Pose[K] {
  if (s === 'R') {
    const own = (pose as Record<string, unknown>)[`${key}R`];
    if (own !== undefined) return own as Pose[K];
  }
  return pose[key];
}

export type Poser = ReturnType<typeof createPoser>;

/** A solver with its own matrices, reused frame after frame. */
export function createPoser() {
  const rest = rigBones.map((b) => restFrame(b));
  const restInverse = rest.map((m) => m.clone().invert());
  const parent = rigBones.map((b) => (b.parent ? bone(b.parent) : -1));
  // Where each bone sits on its parent: the parent's rest frame to its own.
  const offset = rigBones.map((_, i) => (parent[i] < 0 ? rest[i].clone() : restInverse[parent[i]].clone().multiply(rest[i])));
  const lengths = rigBones.map((b) => Math.hypot(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]));
  const restTurn = rigBones.map((_, i) => new Matrix4().extractRotation(rest[i]));

  /** Each bone's posed frame in the world. */
  const posed = rigBones.map(() => new Matrix4());
  /** Each held thing's place in the world: the shared handle, or the left then the right hand's. */
  const held = [new Matrix4(), new Matrix4()];
  /** Where the pad or plate that goes with the feet is. */
  const feet = new Matrix4();
  /** The cables drawn this frame, from their pulleys to what they pull, and how thick: `cables.count` of them. */
  const cables = Object.assign(
    Array.from({ length: 3 }, () => ({ from: new Vector3(), to: new Vector3(), r: 0.004 })),
    { count: 0 },
  );
  /** How far the feet have gone round the clip's `arc` since its first pose, in radians. */
  const arc = { turn: 0 };
  /** How far each limb fell short in the last pose, in metres: left leg, right leg, left arm, right arm. */
  const short = [0, 0, 0, 0];
  /** Which hands held their handle in the last pose: left, right. */
  const gripped = [false, false];
  /** Where each hand ended up against where it reached for: left, right. */
  const slip = [new Vector3(), new Vector3()];

  const root = new Matrix4();
  const local = new Matrix4();
  const spare = new Matrix4();
  const shift = new Matrix4();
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
  const knot = new Vector3();
  const down = new Vector3(0, 0, -1);

  /** Puts bone `i` on its parent as the parent is now, turned by `turn` about its head. */
  function place(i: number, turn?: Matrix4) {
    posed[i].multiplyMatrices(parent[i] < 0 ? root : posed[parent[i]], offset[i]);
    if (turn) posed[i].multiply(turn);
  }

  /** A limb's own turn for side `k`, mirrored for the right, or none. */
  const limbTurn = (turn: Vec3 | undefined, k: number) => (turn ? eulerMatrix(k > 0 ? turn : mirrorTurn(turn), local) : undefined);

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

  /** A hand flat on a surface, palm down, its middle at `at`, its fingers along `fingers`. Sets `target` to the wrist. */
  function plantFrame(at: Vector3, fingers: Vector3, out: Matrix4) {
    along.copy(fingers).addScaledVector(down, -fingers.dot(down)).normalize();
    across.crossVectors(along, down).normalize();
    target.copy(at).addScaledVector(along, -PALM_MIDDLE).addScaledVector(down, -WRIST_UP);
    return out.makeBasis(across, along, down);
  }

  /** Sets every bone, and the held things, for one pose of a clip. Returns how far the hands and feet fall short. */
  function solve(clip: Clip, pose: Pose) {
    root.makeTranslation(...(pose.rootAt ?? clip.rootAt ?? STANDING));
    const turn = pose.rootTurn ?? clip.rootTurn;
    if (turn) root.multiply(eulerMatrix(turn, local));
    if (pose.bodyTurn) {
      const [px, py, pz] = pose.bodyPivot ?? ZERO;
      shift.makeTranslation(px, py, pz).multiply(eulerMatrix(pose.bodyTurn, local)).multiply(spare.makeTranslation(-px, -py, -pz));
      root.premultiply(shift);
    }

    local.makeTranslation(...(pose.pelvisLoc ?? ZERO)).multiply(eulerMatrix(pose.pelvisRot ?? ZERO, spare));
    place(bone('pelvis'), local);
    place(bone('spine'), eulerMatrix(pose.spineRot ?? ZERO, local));
    place(bone('chest'), eulerMatrix(pose.chestRot ?? ZERO, local));
    place(bone('neck'), eulerMatrix(pose.neckRot ?? ZERO, local));
    place(bone('head'), eulerMatrix(pose.headRot ?? ZERO, local));

    let miss = 0;
    short.fill(0);
    for (const [s, k] of SIDES) {
      place(bone(`clavicle.${s}`), limbTurn(sided(pose, 'clavicleRot', s), k));
      const thigh = bone(`thigh.${s}`);
      const shin = bone(`shin.${s}`);
      const foot = bone(`foot.${s}`);
      const ankle = sided(pose, 'ankle', s);
      const knee = sided(pose, 'knee', s);
      if (ankle && knee) {
        start(thigh, from);
        target.set(ankle[0] * k, ankle[1], ankle[2]);
        if (clip.arc) onArc(clip, s, target);
        pole.set(knee[0] * k, knee[1], knee[2]);
        short[k > 0 ? 0 : 1] = reach(thigh, shin);
        miss = Math.max(miss, short[k > 0 ? 0 : 1]);
        // Flat on the floor however the body lies, tipped by `heel`.
        posed[foot].copy(restTurn[foot]);
        const heel = sided(pose, 'heel', s);
        if (heel) posed[foot].premultiply(eulerMatrix([heel, 0, 0], local));
        posed[foot].setPosition(tip);
      } else {
        place(thigh, limbTurn(sided(pose, 'thighRot', s), k));
        place(shin, limbTurn(sided(pose, 'shinRot', s), k));
        place(foot, limbTurn(sided(pose, 'footRot', s), k));
      }
    }

    if (clip.held === 'barbell') {
      if (clip.barOn) {
        point.set(...clip.barOn.at).applyMatrix4(posed[bone(clip.barOn.bone)]);
        held[0].makeTranslation(point.x, point.y, point.z);
      } else {
        held[0].makeTranslation(...(pose.bar ?? ZERO)).multiply(eulerMatrix(pose.barRot ?? ZERO, local));
      }
    } else if (clip.held === 'dumbbells') {
      held[0].makeTranslation(...(pose.db ?? ZERO)).multiply(eulerMatrix(pose.dbRot ?? ZERO, local));
      if (pose.dbR) {
        spare.makeTranslation(...pose.dbR).multiply(eulerMatrix(pose.dbRotR ?? pose.dbRot ?? ZERO, local));
        held[1].multiplyMatrices(MIRROR, spare).multiply(MIRROR);
      } else held[1].multiplyMatrices(MIRROR, held[0]).multiply(MIRROR);
    }

    const holdCurl = clip.curl ?? HELD_CURL;
    for (const [s, k] of SIDES) {
      const i = k > 0 ? 0 : 1;
      const upper = bone(`upper_arm.${s}`);
      const fore = bone(`forearm.${s}`);
      const hand = bone(`hand.${s}`);
      const elbow = sided(pose, 'elbow', s);
      const angle = sided(pose, 'gripAngle', s);
      const plant = sided(pose, 'plant', s);
      const holds = !plant && !!clip.held && !!clip.grip && !!elbow && angle !== undefined && (!clip.oneHand || clip.oneHand === s);
      gripped[i] = holds;
      let curl = LOOSE_CURL;
      if (plant && elbow) {
        const fingers = sided(pose, 'plantFingers', s) ?? [0, -1, 0];
        plantFrame(point.set(plant[0] * k, plant[1], plant[2]), knot.set(fingers[0] * k, fingers[1], fingers[2]), posed[hand]);
        start(upper, from);
        pole.set(elbow[0] * k, elbow[1], elbow[2]);
        short[2 + i] = reach(upper, fore);
        miss = Math.max(miss, short[2 + i]);
        posed[hand].setPosition(tip);
        curl = FLAT;
      } else if (holds) {
        const handle = clip.held === 'barbell' ? held[0] : held[i];
        const x = clip.held === 'barbell' ? (clip.grip!.width ?? 0) * k : 0;
        gripFrame(handle, x, angle!, clip.grip!.thumb * k, s === 'L', posed[hand]);
        start(upper, from);
        pole.set(elbow![0] * k, elbow![1], elbow![2]);
        short[2 + i] = reach(upper, fore);
        miss = Math.max(miss, short[2 + i]);
        slip[i].subVectors(tip, target);
        posed[hand].setPosition(tip);
        curl = holdCurl;
      } else {
        place(upper, limbTurn(sided(pose, 'upperArmRot', s), k));
        place(fore, limbTurn(sided(pose, 'forearmRot', s), k));
        place(hand);
      }
      place(bone(`fingers.${s}`), local.makeRotationX(curl[0] * DEG));
      place(bone(`fingertips.${s}`), local.makeRotationX(curl[1] * DEG));
      place(bone(`thumb.${s}`), local.makeRotationX(curl[2] * DEG));
    }

    // What's out of reach comes to the hands, as a bar hangs from straight arms; one on the body or
    // fixed in the world stays put.
    if (clip.held && !clip.barOn && !clip.fixedHold) {
      if (clip.held === 'barbell') {
        const hands = gripped.filter(Boolean).length;
        if (hands > 0) {
          point.set(0, 0, 0);
          gripped.forEach((g, i) => g && point.add(slip[i]));
          point.divideScalar(hands);
          held[0].premultiply(local.makeTranslation(point.x, point.y, point.z));
        }
      } else {
        gripped.forEach((g, i) => g && held[i].premultiply(local.makeTranslation(slip[i].x, slip[i].y, slip[i].z)));
      }
    }

    arc.turn = 0;
    if (clip.feetProp) {
      point.setFromMatrixPosition(posed[bone('foot.L')]).add(knot.setFromMatrixPosition(posed[bone('foot.R')])).multiplyScalar(0.5);
      const [ax, ay, az] = clip.feetProp.at ?? ZERO;
      if (clip.arc) {
        // The pad goes round the pivot with the feet, as if on the machine's arm: placed where it sits
        // at the first pose, turned by how far the ankles have gone round since.
        const [, py, pz] = clip.arc;
        const first = sided(clip.poses[0], 'ankle', 'L') ?? ZERO;
        const turn = Math.atan2(point.z - pz, point.y - py) - Math.atan2(first[2] - pz, first[1] - py);
        // The shorter way round: never a whole turn the other way.
        arc.turn = turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
        feet
          .makeTranslation(0, py, pz)
          .multiply(local.makeRotationX(arc.turn))
          .multiply(spare.makeTranslation(point.x + ax, first[1] + ay - py, first[2] + az - pz))
          .multiply(eulerMatrix(clip.feetProp.turn ?? ZERO, local));
      } else {
        feet.makeTranslation(point.x + ax, point.y + ay, point.z + az).multiply(eulerMatrix(clip.feetProp.turn ?? ZERO, local));
      }
    }

    cables.count = 0;
    const add = (a: Vector3, b: Vector3, r: number) => {
      const c = cables[cables.count++];
      c.from.copy(a);
      c.to.copy(b);
      c.r = r;
    };
    // Between the rings of its two handles, thinner the further it's pulled.
    if (clip.band) {
      [knot, joint].forEach((ring, i) => ring.set(0, 0, HANDLE_RING).applyMatrix4(held[i]));
      add(knot, joint, 0.0075 * Math.min(1, Math.max(0.6, Math.sqrt(0.5 / Math.max(knot.distanceTo(joint), 0.01)))));
    }
    const pulleys = clip.cables;
    if (pulleys?.length) {
      const pulley = (n: number) => {
        const p = pulleys[Math.min(n, pulleys.length - 1)];
        return point.set(n === 1 ? -p[0] : p[0], p[1], p[2]);
      };
      if (clip.held === 'barbell') add(pulley(0), knot.setFromMatrixPosition(held[0]), 0.004);
      else if (clip.rope) {
        // One cable to where the rope's ends meet, then the rope down to each hand.
        joint.setFromMatrixPosition(held[0]).add(tip.setFromMatrixPosition(held[1])).multiplyScalar(0.5);
        knot.copy(pulley(0)).sub(joint).normalize().multiplyScalar(ROPE_REACH).add(joint);
        add(pulley(0), knot, 0.004);
        add(knot, joint.setFromMatrixPosition(held[0]), 0.011);
        add(knot, joint.setFromMatrixPosition(held[1]), 0.011);
      } else {
        for (const i of [0, 1]) {
          if (clip.oneHand && clip.oneHand !== (i === 0 ? 'L' : 'R')) continue;
          add(pulley(i), knot.setFromMatrixPosition(held[i]), 0.004);
        }
      }
    }
    return miss;
  }

  return {
    posed,
    held,
    feet,
    arc,
    cables,
    short,
    gripped,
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

/**
 * Moves an ankle's target onto the circle round the clip's `arc` that the first pose's ankle sits on, so
 * the feet swing round the machine's pivot rather than straight from one pose to the next.
 */
function onArc(clip: Clip, s: 'L' | 'R', target: Vector3) {
  const [, py, pz] = clip.arc!;
  const first = sided(clip.poses[0], 'ankle', s);
  if (!first) return;
  const radius = Math.hypot(first[1] - py, first[2] - pz);
  const dy = target.y - py;
  const dz = target.z - pz;
  const now = Math.hypot(dy, dz);
  if (now < 1e-9) return;
  target.y = py + (dy / now) * radius;
  target.z = pz + (dz / now) * radius;
}

/** A part's place in its piece: at its middle, turned. */
export function partMatrix(part: { at: Vec3; turn?: Vec3 }, out = new Matrix4()) {
  out.makeTranslation(...part.at);
  if (part.turn) out.multiply(eulerMatrix(part.turn, new Matrix4()));
  return out;
}

/** The benches, racks and machines of a clip, each with its place. */
export function fixedProps(clip: Clip) {
  return (clip.fixed ?? []).map((f) => ({
    prop: f.prop,
    matrix: new Matrix4().makeTranslation(...f.at).multiply(eulerMatrix(f.turn ?? ZERO, new Matrix4())),
  }));
}

/** What the clip holds: each thing drawn, and which of the poser's `held` places it takes. */
export function heldProps(clip: Clip): { prop: PropName; at: number }[] {
  if (clip.held === 'barbell') return [{ prop: clip.barProp ?? 'barbell', at: 0 }];
  if (clip.held === 'dumbbells') {
    const prop = clip.dumbbellProp ?? 'dumbbell';
    if (clip.oneHand) return [{ prop, at: clip.oneHand === 'L' ? 0 : 1 }];
    return [
      { prop, at: 0 },
      { prop, at: 1 },
    ];
  }
  return [];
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
