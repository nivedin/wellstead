/**
 * Each exercise's rep as pose code: two or three poses the body moves between, which `solver.ts` turns
 * into the whole body each frame.
 *
 * Positions are Blender's, as `assets/body/rig.json` has them: metres, Z up, the body facing -Y,
 * standing on the floor at Z 0. Give left-side values only; the right side is mirrored. Pose keys:
 *   pelvisLoc       the hips' move in the pelvis bone's own space: Y up, Z forward
 *   <bone>Rot       degrees about the bone's X (bends it forward), Y (twists it) and Z
 *   ankle, knee     where the left ankle goes, and a point the knee points towards
 *   heel            degrees the feet tip about X, heels up
 *   bar, barRot     the barbell's middle and its turn
 *   db, dbRot       the left dumbbell's middle and its turn
 *   gripAngle       the way the hand points round the handle: 90 up, -90 down, 0 back, 180 forward
 *   elbow           a point the left elbow points towards
 * Each pose keeps whatever the one before it set. `tempo` is the seconds of the first move and of the
 * way back; `concentric` says which of them lifts.
 */
export type Vec3 = readonly [number, number, number];

export type Pose = {
  pelvisLoc?: Vec3;
  pelvisRot?: Vec3;
  spineRot?: Vec3;
  chestRot?: Vec3;
  neckRot?: Vec3;
  headRot?: Vec3;
  ankle?: Vec3;
  knee?: Vec3;
  heel?: number;
  bar?: Vec3;
  barRot?: Vec3;
  db?: Vec3;
  dbRot?: Vec3;
  gripAngle?: number;
  elbow?: Vec3;
};

export type ClipView = { id: string; label: string; dir: Vec3 };

export type Clip = {
  id: string;
  held?: 'barbell' | 'dumbbells';
  /** Where the body stands, and how it's turned: lying down for a bench. */
  rootAt?: Vec3;
  rootTurn?: Vec3;
  /** A bench's middle on the floor. */
  bench?: Vec3;
  /** A barbell carried on the back, placed this far from the chest bone's start, in its own space. */
  barOn?: Vec3;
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

const STANDING: Vec3 = [0, 0, 0.907];
const LYING = { rootAt: [0, 0, 0.565] as Vec3, rootTurn: [-90, 0, 0] as Vec3 };
const ANKLE: Vec3 = [0.085, 0.03, 0.077];
const KNEE_AHEAD: Vec3 = [0.15, -1.2, 0.55];
const STAND_VIEWS: ClipView[] = [
  { id: 'q', label: '3/4', dir: [1.3, -1.7, 0.45] },
  { id: 'side', label: 'Side', dir: [1, 0, 0.06] },
  { id: 'front', label: 'Front', dir: [0, -1, 0.12] },
];
const LYING_VIEWS: ClipView[] = [
  { id: 'q', label: '3/4', dir: [1.55, 1.6, 0.95] },
  { id: 'side', label: 'Side', dir: [2.4, -1.6, 0.3] },
  { id: 'top', label: 'Top', dir: [0.02, -0.22, 2.7] },
];
const BENCH_LEGS = { ankle: [0.26, -0.44, 0.08] as Vec3, knee: [0.25, -0.55, 1.6] as Vec3 };
const HINGE = { pelvisRot: [72, 0, 0] as Vec3, pelvisLoc: [0, -0.07, -0.17] as Vec3, neckRot: [-15, 0, 0] as Vec3, headRot: [-10, 0, 0] as Vec3 };

const benchPress: Clip = {
  id: 'bench_press',
  held: 'barbell',
  ...LYING,
  bench: [0, 0.33, 0],
  grip: { width: 0.3, thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: LYING_VIEWS,
  poses: [
    { bar: [0, 0.45, 1.1], gripAngle: 90, elbow: [0.9, 0.3, 0.2], ...BENCH_LEGS },
    { bar: [0, 0.41, 0.93] },
    { bar: [0, 0.35, 0.765] },
  ],
};

const benchPressDumbbell: Clip = {
  id: 'bench_press_db',
  held: 'dumbbells',
  ...LYING,
  bench: [0, 0.33, 0],
  grip: { thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: LYING_VIEWS,
  poses: [
    { db: [0.17, 0.45, 1.09], gripAngle: 90, elbow: [0.9, 0.3, 0.2], ...BENCH_LEGS },
    { db: [0.3, 0.38, 0.8] },
  ],
};

const squat: Clip = {
  id: 'squat',
  held: 'barbell',
  rootAt: STANDING,
  barOn: [0, 0.3, -0.085],
  grip: { width: 0.3, thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: STAND_VIEWS,
  poses: [
    { gripAngle: 90, elbow: [0.45, 1.0, 0.9], ankle: [0.11, 0.03, 0.077], knee: [0.3, -1.2, 0.55] },
    { pelvisLoc: [0, -0.45, -0.2], pelvisRot: [38, 0, 0], neckRot: [-18, 0, 0], headRot: [-8, 0, 0] },
  ],
};

const deadlift: Clip = {
  id: 'deadlift',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.24, thumb: -1 },
  tempo: [1.1, 1.5],
  holds: [0.4, 0.3],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    {
      pelvisLoc: [0, -0.4, -0.1],
      pelvisRot: [56, 0, 0],
      neckRot: [-12, 0, 0],
      headRot: [-10, 0, 0],
      bar: [0, -0.07, 0.225],
      gripAngle: -90,
      elbow: [0.35, 0.8, 0.6],
      ankle: ANKLE,
      knee: KNEE_AHEAD,
    },
    { pelvisLoc: [0, 0, 0], pelvisRot: [0, 0, 0], neckRot: [0, 0, 0], headRot: [0, 0, 0], bar: [0, -0.1, 0.86] },
  ],
};

const romanianDeadlift: Clip = {
  id: 'romanian_deadlift',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.24, thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: STAND_VIEWS,
  poses: [
    { bar: [0, -0.1, 0.86], gripAngle: -90, elbow: [0.35, 0.8, 0.6], ankle: ANKLE, knee: KNEE_AHEAD },
    { ...HINGE, bar: [0, -0.05, 0.42] },
  ],
};

const romanianDeadliftDumbbell: Clip = {
  ...romanianDeadlift,
  id: 'romanian_deadlift_db',
  held: 'dumbbells',
  grip: { thumb: -1 },
  poses: [
    { db: [0.17, -0.11, 0.84], gripAngle: -90, elbow: [0.35, 0.8, 0.6], ankle: ANKLE, knee: KNEE_AHEAD },
    { ...HINGE, db: [0.15, -0.06, 0.42] },
  ],
};

const overheadPress: Clip = {
  id: 'overhead_press',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.25, thumb: -1 },
  tempo: [1.0, 1.6],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    { bar: [0, -0.21, 1.49], gripAngle: 100, elbow: [0.5, -1.2, 0.6], neckRot: [-8, 0, 0], ankle: ANKLE, knee: KNEE_AHEAD },
    { bar: [0, -0.1, 1.78], gripAngle: 95, elbow: [0.9, -0.5, 1.2], neckRot: [-4, 0, 0] },
    { bar: [0, 0, 2.0], gripAngle: 90, elbow: [0.9, 0.2, 1.8], neckRot: [4, 0, 0] },
  ],
};

const bentOverRow: Clip = {
  id: 'bent_over_row',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.25, thumb: -1 },
  tempo: [1.0, 1.6],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    {
      pelvisLoc: [0, -0.12, -0.14],
      pelvisRot: [52, 0, 0],
      neckRot: [-15, 0, 0],
      headRot: [-10, 0, 0],
      bar: [0, -0.3, 0.5],
      gripAngle: -90,
      elbow: [0.5, 0.6, 0.6],
      ankle: ANKLE,
      knee: KNEE_AHEAD,
    },
    { bar: [0, -0.17, 0.84], elbow: [0.45, 1.0, 1.6] },
  ],
};

const lateralRaise: Clip = {
  id: 'lateral_raise',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: [STAND_VIEWS[2], STAND_VIEWS[0], STAND_VIEWS[1]],
  poses: [
    { db: [0.25, -0.05, 0.8], dbRot: [0, 0, 90], gripAngle: -90, elbow: [0.5, 0.5, 0.9], chestRot: [5, 0, 0], ankle: ANKLE, knee: KNEE_AHEAD },
    { db: [0.78, -0.08, 1.38], gripAngle: -180, elbow: [0.6, 0.4, 2.1] },
  ],
};

const bicepCurl: Clip = {
  id: 'bicep_curl',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: 1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    { db: [0.25, -0.07, 0.82], gripAngle: -90, elbow: [0.3, 0.9, 0.6], ankle: ANKLE, knee: KNEE_AHEAD },
    { db: [0.25, -0.27, 1.08], gripAngle: -180 },
    { db: [0.24, -0.23, 1.27], gripAngle: -255 },
  ],
};

export const clips: readonly Clip[] = [
  benchPress,
  benchPressDumbbell,
  squat,
  deadlift,
  romanianDeadlift,
  romanianDeadliftDumbbell,
  overheadPress,
  bentOverRow,
  lateralRaise,
  bicepCurl,
];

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
    const from = a[key] ?? b[key];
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
