/**
 * The body on its turntable, on Profile and Workout: how it's lit and seen, and how `assets/body/turntable.bin` holds it. The lamps stay where they
 * are as it turns, so what of each one falls on any point of the body only depends on which way it faces: a short sum of
 * waves for each point, worked out once by `scripts/one/turntable.ts`, soft shadows and all.
 *
 * In metres, Z up, facing down Y, as the clips and the rig are.
 */

type Three = [number, number, number];
/** A soft box: its light in Blender's watts, how large it is, and how many degrees its light spreads. */
export type Lamp = { power: number; at: Three; size: [number, number]; aim: Three; spread: number };

export const TOP: Lamp = { power: 15, at: [-0.1, -0.3, 3.4], size: [0.5, 0.4], aim: [0, 0, 0.95], spread: 40 };
export const FRONT: Lamp = { power: 13, at: [-1.4, -2.8, 2.0], size: [0.6, 0.5], aim: [0, 0, 1.0], spread: 38 };
/** Behind the body, at its left and its right: the same lamp seen from two sides. */
export const RIMS: [Lamp, Lamp] = [
  { power: 24, at: [-1.7, 1.0, 1.5], size: [0.2, 1.9], aim: [0, 0, 0.95], spread: 60 },
  { power: 24, at: [1.7, 1.0, 1.5], size: [0.2, 1.9], aim: [0, 0, 0.95], spread: 60 },
];
/** By day there's one large one over it and one at the front left, and the sky all round. */
export const DAY: [Lamp, Lamp] = [
  { power: 30, at: [0, -0.4, 3.4], size: [3, 3], aim: [0.2, 0, 0.6], spread: 170 },
  { power: 10, at: [-1.6, -2.2, 2.0], size: [1.6, 1.6], aim: [0.2, 0, 0.9], spread: 140 },
];
export const SKY = 0.95;
/** Blender's watts to light here. */
export const WATT = 0.25;

/** How many waves each one's light is told in, besides its mean. */
export const WAVES = { top: 2, front: 4, rim: 5, day: 4 };
export type Lit = keyof typeof WAVES;
export const LIT = Object.keys(WAVES) as Lit[];
/** A point's numbers: a mean, then a cosine and a sine for each wave, one light after another. */
export const NUMBERS = LIT.reduce((sum, light) => sum + 1 + 2 * WAVES[light], 0);
/** In fours, which is how they're sent to be drawn. */
export const FOURS = Math.ceil(NUMBERS / 4);

/** What a point is of, after the twelve muscles and 0 for the rest of the body. */
export const PART = { rest: 0, core: 13, disc: 14, tick: 15 };
/** The disc it stands on. */
export const DISC = 0.44;
export const TICKS = 72;

/** The stage it's drawn on, in points, and the camera: a metre at the body's middle is `METRE` points. */
export const STAGE = { width: 270, height: 560 };
const EYE: Three = [0, -5.6, 1.25];
const LOOK: Three = [0, 0, 0.88];
const METRE = 262;
/** It isn't square to you when it faces you, so it has depth. In radians. */
export const TURNED = (22 * Math.PI) / 180;

/** What the body's seen through, in points: a metre takes `metre` of them where the camera looks, which is `middle` down the view. */
export type View = {
  eye: Three;
  look: Three;
  metre: number;
  middle: number;
  width: number;
  height: number;
  /** With one, it stands on nothing and goes into the page: by here from the top, from here on to the foot, and between these when it's cut at the hips. */
  fades?: { head: number; foot: number; hips: [number, number] };
};
/** On Profile: all of it, on its disc. */
export const PROFILE: View = { eye: EYE, look: LOOK, metre: METRE, middle: STAGE.height / 2, ...STAGE };
/** On Workout: closer up, and as wide as the body gets with its arms out, whichever way it's turned. */
export const WORKOUT: View = {
  eye: [0, -4.6, 1.42],
  look: [0, 0, 1.2],
  metre: 346,
  middle: 280,
  width: 240,
  height: 470,
  fades: { head: 60, foot: 350, hips: [31, 164] },
};
/** On a finished workout: closer still, up against what it came to. */
export const PAST: View = {
  eye: [0, -4.6, 1.42],
  look: [0, 0, 1.36],
  metre: 440,
  middle: 215,
  width: 390,
  height: 430,
  fades: { head: 1, foot: 235, hips: [31, 164] },
};
/** What each part of it did: all of the body, head to foot. */
export const WHOLE: View = { eye: [0, -4.6, 1.04], look: [0, 0, 0.9], metre: 332, middle: 310, width: 300, height: 668 };
/** Where the camera goes from there: up, in metres, and in closer; and whether it sees the body from the hips down. */
export type Framing = { up: number; closer: number; hips: boolean };
/** As the view itself has it. */
export const ALL: Framing = { up: 0, closer: 1, hips: false };

/** How far the camera is from what it looks at. */
export const awayIn = ({ eye, look }: View) => Math.hypot(look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]);

export type Model = {
  points: number;
  /** x, y and z over `scale`, and how open it is to the sky. */
  position: Int16Array;
  scale: number;
  /** Which way it faces, and what it's of. */
  normal: Int8Array;
  /** `FOURS` for each point, in order, each number over its own `most`. */
  waves: Int8Array[];
  most: Float32Array;
  index: Uint16Array;
};

const HEAD = 12 + NUMBERS * 4;

export function readTurntable(data: ArrayBuffer): Model {
  const view = new DataView(data);
  const [points, corners, scale] = [view.getUint32(0, true), view.getUint32(4, true), view.getFloat32(8, true)];
  let at = HEAD;
  const next = <T>(of: new (data: ArrayBuffer, at: number, length: number) => T, length: number, bytes: number): T => {
    const part = new of(data, at, length);
    at += length * bytes;
    return part;
  };
  return {
    points,
    scale,
    most: new Float32Array(data, 12, NUMBERS),
    position: next(Int16Array, points * 4, 2),
    normal: next(Int8Array, points * 4, 1),
    waves: Array.from({ length: FOURS }, () => next(Int8Array, points * 4, 1)),
    index: next(Uint16Array, corners, 2),
  };
}

export function writeTurntable({ points, position, scale, normal, waves, most, index }: Model): ArrayBuffer {
  const data = new ArrayBuffer(HEAD + points * (12 + FOURS * 4) + Math.ceil(index.length / 2) * 4);
  const view = new DataView(data);
  view.setUint32(0, points, true);
  view.setUint32(4, index.length, true);
  view.setFloat32(8, scale, true);
  new Float32Array(data, 12, NUMBERS).set(most);
  const own = readTurntable(data);
  own.position.set(position);
  own.normal.set(normal);
  own.waves.forEach((four, i) => four.set(waves[i]));
  own.index.set(index);
  return data;
}

const angle = ([x, y]: Three) => Math.atan2(y, x);

/** What a light's waves are multiplied by to give it for the body turned so far: 1, then each wave's cosine and sine. */
const wavesOf = (light: Lit, turn: number) => [1, ...Array.from({ length: WAVES[light] }, (_, n) => [Math.cos((n + 1) * turn), Math.sin((n + 1) * turn)]).flat()];

/**
 * What to multiply a point's numbers by for how each lamp falls on it, with the body turned so far: a row for the top
 * lamp, the front one, each rim and the day.
 */
export function rowsAt(turn: number): number[][] {
  const rims = RIMS.map((rim) => angle(RIMS[1].at) - angle(rim.at) + turn);
  const rows: [Lit, number][] = [['top', turn], ['front', turn], ['rim', rims[0]], ['rim', rims[1]], ['day', turn]];
  return rows.map(([light, at]) =>
    LIT.flatMap((of) => (of === light ? wavesOf(light, at) : new Array<number>(1 + 2 * WAVES[of]).fill(0))),
  );
}

const less = (a: Three, b: Three): Three => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Three, b: Three): Three => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Three): Three => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};
const dot = (a: Three, b: Three) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The camera's own three ways, and how many points a metre is a metre from it. */
function through({ eye, look, metre }: View) {
  const ahead = unit(less(look, eye));
  const right = unit(cross(ahead, [0, 0, 1]));
  return { ahead, right, above: cross(right, ahead), focal: metre * Math.hypot(...less(look, eye)) };
}

/** Where a place on the body is in a view of it, and how many points a metre is there, with the body turned so far. */
export function placeIn(view: View, { up, closer }: Framing, turn: number, [x, y, z]: Readonly<Three>) {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const { ahead, right, above, focal } = through(view);
  const from = less([x * c - y * s, x * s + y * c, z - up], view.eye);
  const metre = (focal * closer) / dot(from, ahead);
  return { x: view.width / 2 + dot(from, right) * metre, y: view.middle - dot(from, above) * metre, metre };
}
/** How far back the core is drawn, so it doesn't come through the muscles over it. */
export const SUNK = 0.022;
/** How far round a finger reaches, in points. */
const FINGER = 7;
/** Where it's looked: under its middle, then all round it. */
const SPOTS = [[0, 0], ...Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3) * FINGER, Math.sin((i * Math.PI) / 3) * FINGER])];

/** How much of the index is the body's own: the disc and its ticks come after it. */
export function withoutDisc({ index, normal }: Pick<Model, 'index' | 'normal'>): number {
  let end = index.length;
  while (end > 0 && normal[index[end - 1] * 4 + 3] >= PART.disc) end -= 3;
  return end;
}

/**
 * The muscle at a point of a view with the body turned so far, or if there's none right there, the one that's most
 * under the finger. 0 for neither.
 */
export function muscleAt(
  { points, position, scale, normal, index }: Model,
  turn: number,
  x: number,
  y: number,
  view: View = PROFILE,
): number {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const { eye, middle, width } = view;
  const { ahead, right, above, focal } = through(view);
  const over = new Float32Array(points);
  const down = new Float32Array(points);
  const deep = new Float32Array(points);
  const k = scale / 32767;
  for (let i = 0; i < points; i++) {
    const [px, py] = [position[i * 4] * k, position[i * 4 + 1] * k];
    const [dx, dy, dz] = [px * c - py * s - eye[0], px * s + py * c - eye[1], position[i * 4 + 2] * k - eye[2]];
    const far = dx * ahead[0] + dy * ahead[1] + dz * ahead[2];
    over[i] = width / 2 + (focal * (dx * right[0] + dy * right[1] + dz * right[2])) / far - x;
    down[i] = middle - (focal * (dx * above[0] + dy * above[1] + dz * above[2])) / far - y;
    deep[i] = far;
  }

  const near = SPOTS.map(() => Infinity);
  const found = SPOTS.map(() => 0);
  for (let i = 0; i < index.length; i += 3) {
    const [p, q, r] = [index[i], index[i + 1], index[i + 2]];
    const [ax, bx, cx] = [over[p], over[q], over[r]];
    if ((ax > FINGER && bx > FINGER && cx > FINGER) || (ax < -FINGER && bx < -FINGER && cx < -FINGER)) continue;
    const [ay, by, cy] = [down[p], down[q], down[r]];
    if ((ay > FINGER && by > FINGER && cy > FINGER) || (ay < -FINGER && by < -FINGER && cy < -FINGER)) continue;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const part = normal[p * 4 + 3];
    for (let n = 0; n < SPOTS.length; n++) {
      const [sx, sy] = SPOTS[n];
      const u = ((bx - sx) * (cy - sy) - (by - sy) * (cx - sx)) / area;
      const v = ((cx - sx) * (ay - sy) - (cy - sy) * (ax - sx)) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const far = deep[p] * u + deep[q] * v + deep[r] * (1 - u - v) + (part === PART.core ? SUNK : 0);
      if (far >= near[n]) continue;
      near[n] = far;
      found[n] = part;
    }
  }

  const muscles = found.map((part) => (part < PART.core ? part : 0));
  if (muscles[0] > 0) return muscles[0];
  const times = new Map<number, number>();
  for (const muscle of muscles) if (muscle > 0) times.set(muscle, (times.get(muscle) ?? 0) + 1);
  return [...times].reduce((most, one) => (one[1] > most[1] ? one : most), [0, 0])[0];
}
