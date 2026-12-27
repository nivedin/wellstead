import type { PropName } from './props';

/**
 * A rep as pose code: two or three poses the body moves between, which `solver.ts` turns into the whole
 * body each frame.
 *
 * Positions are Blender's, as `assets/body/rig.json` has them: metres, Z up, the body facing -Y,
 * standing on the floor at Z 0. Give left-side values; the right side mirrors them, unless a key ending
 * in R gives the right its own (still written as if for the left, so mirrored). Pose keys:
 *   rootAt, rootTurn   where the body stands and how it's turned (lying down is -90 about X)
 *   bodyTurn           degrees the whole body turns about `bodyPivot`, a point in the world: a push-up's
 *                      body pivots on its toes, a hip thrust's on its shoulders
 *   pelvisLoc          the hips' move in the pelvis bone's own space: Y up the body, Z out of its front
 *   <bone>Rot          degrees about the bone's X, Y (its own axis) and Z. Spine, chest, neck and head
 *                      bend forward with X. A thigh swings forward with X; a shin and a forearm bend
 *                      (knee, elbow) with -X; an upper arm swings forward with -X; Z takes a limb out
 *                      to the side. Limbs take these when they aren't reaching for anything.
 *   clavicleRot        the shoulder girdle: X shrugs it up
 *   ankle, knee        where the ankle goes, and a point the knee points towards
 *   heel               degrees the foot tips about X, heel up
 *   bar, barRot        the barbell's (or other shared handle's) middle and its turn
 *   db, dbRot          the left dumbbell's middle and its turn
 *   gripAngle          the way the hand points round the handle: 90 up, -90 down, 0 back, 180 forward
 *   elbow              a point the elbow points towards
 *   plant, plantFingers  a hand flat on the floor or a bench: where the middle of the palm is, and the
 *                      way its fingers point (forward when left out)
 * Each pose keeps whatever the one before it set. `tempo` is the seconds of the first move and of the
 * way back; `concentric` says which of them lifts.
 */
export type Vec3 = readonly [number, number, number];

type SidedKeys = {
  ankle: Vec3;
  knee: Vec3;
  heel: number;
  thighRot: Vec3;
  shinRot: Vec3;
  footRot: Vec3;
  clavicleRot: Vec3;
  upperArmRot: Vec3;
  forearmRot: Vec3;
  elbow: Vec3;
  gripAngle: number;
  plant: Vec3;
  plantFingers: Vec3;
};

export type Pose = Partial<SidedKeys> & { [K in keyof SidedKeys as `${K}R`]?: SidedKeys[K] } & {
  rootAt?: Vec3;
  rootTurn?: Vec3;
  bodyTurn?: Vec3;
  bodyPivot?: Vec3;
  pelvisLoc?: Vec3;
  pelvisRot?: Vec3;
  spineRot?: Vec3;
  chestRot?: Vec3;
  neckRot?: Vec3;
  headRot?: Vec3;
  bar?: Vec3;
  barRot?: Vec3;
  db?: Vec3;
  dbRot?: Vec3;
  dbR?: Vec3;
  dbRotR?: Vec3;
};

export type ClipView = { id: string; label: string; dir: Vec3 };

export type Clip = {
  id: string;
  /** What the hands hold: one handle both share (a barbell, a cable bar), or one each. */
  held?: 'barbell' | 'dumbbells';
  /** What's drawn for the shared handle, a barbell unless said. */
  barProp?: PropName;
  /** What's drawn for each hand's handle, a dumbbell unless said. */
  dumbbellProp?: PropName;
  /** Only this hand holds its handle; the other is free. */
  oneHand?: 'L' | 'R';
  /** The handle is fixed in the world, as a pull-up bar is: it never comes to the hands. */
  fixedHold?: boolean;
  /** Where the body stands and how it's turned, when the poses don't say. */
  rootAt?: Vec3;
  rootTurn?: Vec3;
  /** A barbell carried on the body: this far from the start of a bone, in the bone's own space. */
  barOn?: { bone: 'chest' | 'pelvis'; at: Vec3 };
  /** Benches, racks and machines, each where it stands, turned in degrees. */
  fixed?: readonly { prop: PropName; at: Vec3; turn?: Vec3 }[];
  /**
   * A machine's pivot beside the knee: the ankles swing round it on an arc, and the feet's pad goes round
   * with them as if on the machine's arm.
   */
  arc?: Vec3;
  /** A pad or plate that goes where the feet go: placed this far from between the ankles, turned. */
  feetProp?: { prop: PropName; at?: Vec3; turn?: Vec3 };
  /** Cables: where each runs from (its pulley), to the shared handle or to each hand's, mirrored. */
  cables?: readonly Vec3[];
  /** Each hand holds a rope's end; one cable runs to where the ends meet. */
  rope?: boolean;
  /** Each hand holds the end of a band, which is stretched between them. */
  band?: boolean;
  /** Where the left hand holds a barbell, from its middle, and which way its thumb points along the handle. */
  grip?: { width?: number; thumb: 1 | -1 };
  /** Degrees the fingers, their tips and the thumb close round a handle. */
  curl?: Vec3;
  tempo: readonly [number, number];
  holds?: readonly [number, number];
  concentric: 'first' | 'second';
  views: readonly ClipView[];
  poses: readonly Pose[];
};

/** Standing on the floor: where the root sits for the rig's own height. */
export const STANDING: Vec3 = [0, 0, 0.907];

/** What a pose leaves out: the body as it stands. */
const NEUTRAL: Pose = { pelvisLoc: [0, 0, 0], pelvisRot: [0, 0, 0], spineRot: [0, 0, 0], chestRot: [0, 0, 0], neckRot: [0, 0, 0], headRot: [0, 0, 0] };

const resolved = new WeakMap<Clip, Pose[]>();

/** The clip's poses, each with what the ones before it set. */
function posesOf(clip: Clip): Pose[] {
  let poses = resolved.get(clip);
  if (!poses) {
    let current = NEUTRAL;
    poses = clip.poses.map((pose) => (current = { ...current, ...pose }));
    resolved.set(clip, poses);
  }
  return poses;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Where a key starts when only a later pose sets it: turns from none, a heel from flat, the body from
 * where the clip stands. Anything else (a place to reach for) starts where it ends.
 */
function startOf(clip: Clip, key: string): number | Vec3 | undefined {
  if (key === 'rootAt') return clip.rootAt ?? STANDING;
  if (key === 'rootTurn') return clip.rootTurn ?? [0, 0, 0];
  if (/(Rot|Turn|Loc)R?$/.test(key)) return [0, 0, 0];
  if (/^heelR?$/.test(key)) return 0;
  return undefined;
}

/** The pose a share `p` of the way from the clip's first pose to its last. */
export function poseAt(clip: Clip, p: number): Pose {
  const poses = posesOf(clip);
  // One pose is a position held still, such as a plank.
  if (poses.length === 1) return poses[0];
  const span = poses.length - 1;
  // Easing can land a hair outside 0 to 1.
  const at = Math.min(1, Math.max(0, p)) * span;
  const i = Math.min(Math.floor(at), span - 1);
  const t = at - i;
  const a = poses[i] as Record<string, number | Vec3>;
  const b = poses[i + 1] as Record<string, number | Vec3>;
  const out: Record<string, number | Vec3> = {};
  for (const key in b) {
    const from = a[key] ?? startOf(clip, key) ?? b[key];
    const to = b[key];
    out[key] =
      typeof to === 'number'
        ? mix(from as number, to, t)
        : ([mix((from as Vec3)[0], to[0], t), mix((from as Vec3)[1], to[1], t), mix((from as Vec3)[2], to[2], t)] as const);
  }
  return out as Pose;
}

/** Eases a move in and out, with no jolt at either end. */
const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

const holdsOf = (clip: Clip) => clip.holds ?? [0.3, 0.15];

/** One rep, holds included, in seconds. */
export function repSeconds(clip: Clip) {
  const [a, b] = holdsOf(clip);
  return a + clip.tempo[0] + b + clip.tempo[1];
}

/**
 * Where a looping rep is `seconds` in: the share of the way through the movement, and how hard that
 * moment works, from 0 to 1. `farEnd` is the pause between the two moves.
 */
export function phase(clip: Clip, seconds: number): { p: number; effort: number; farEnd: boolean } {
  const [holdA, holdB] = holdsOf(clip);
  const [first, second] = clip.tempo;
  const lifts = clip.concentric === 'first';
  let s = seconds % repSeconds(clip);
  if (s < 0) s += repSeconds(clip);
  if (s < holdA) return { p: 0, effort: 0.35, farEnd: false };
  s -= holdA;
  if (s < first) return { p: smoother(s / first), effort: lifts ? 1 : 0.6, farEnd: false };
  s -= first;
  if (s < holdB) return { p: 1, effort: 0.8, farEnd: true };
  s -= holdB;
  return { p: 1 - smoother(Math.min(s / second, 1)), effort: lifts ? 0.6 : 1, farEnd: false };
}
