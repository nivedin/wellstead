import { Color, Vector3, type BufferGeometry, type Matrix4 } from 'three';

import { BONE_COUNT } from '@/lib/motion/solver';

import { FINISHES, KIND, PLACES } from './shaders';
import type { Finish, Shoot, Thing } from './shoot';

/** What a photograph of a lifter and the live one are both made with: the colours, the lamps' strength, and how it's all sent. */

/** The plates' numbers, white on nothing, each in a cell of its own twice as wide as it's tall. */
export type Ink = { pixels: Uint8Array; width: number; height: number; labels: string[]; across: number };

export type Look = {
  /** The muscles' colour at rest, helping, and at work. */
  clay: string;
  help: string;
  hot: string;
  /** Rough, mirror, lacquer, and what's left of the light between the muscles: at rest, then at work. */
  skin: readonly number[];
  /** Colour, how rough, how strongly it reflects head on, how much of it is metal, and how bright a day looks in it from below. */
  finishes: Record<Finish, readonly [string, number, number, number, number?]>;
  /** The even light all round, as bright as this. */
  sky: readonly [number, number, number];
};

/** The working muscles are always burgundy here: they're turned to the accent as the picture is shown. */
export const NIGHT: Look = {
  clay: '#2C2C31',
  help: '#6E2036',
  hot: '#A81540',
  skin: [0.52, 0.028, 0, 0.3, 0.42, 0.032, 0.12, 0.3],
  finishes: {
    frame: ['#1B1B1F', 0.38, 0.04, 0.55],
    pad: ['#121216', 0.55, 0.028, 0],
    steel: ['#CDCED1', 0.24, 0.04, 1],
    knurl: ['#C5C7CC', 0.4, 0.04, 1],
    iron: ['#18181B', 0.55, 0.034, 0],
    plate: ['#8D8E91', 0.33, 0.04, 1],
    ink: ['#E2E2E3', 0.55, 0.04, 0],
    darkInk: ['#262627', 0.5, 0.04, 0],
    floor: ['#070708', 0.5, 0.03, 0],
  },
  sky: [0, 0, 0],
};
export const DAY: Look = {
  clay: '#B9BAC2',
  help: '#D9849A',
  hot: '#C8234F',
  skin: [0.6, 0.024, 0, 0.42, 0.42, 0.032, 0.12, 0.42],
  finishes: {
    frame: ['#C6C7CD', 0.38, 0.04, 0.55, 0.5],
    pad: ['#D3D4DA', 0.55, 0.028, 0, 0.3],
    steel: ['#C9CBD2', 0.24, 0.04, 1, 0.95],
    knurl: ['#C4C5CA', 0.34, 0.04, 1, 0.2],
    iron: ['#26262A', 0.62, 0.034, 0, 0.95],
    plate: ['#B8BAC2', 0.33, 0.04, 1, 0.95],
    ink: ['#E0E0E3', 0.55, 0.04, 0, 0.5],
    darkInk: ['#262628', 0.5, 0.04, 0, 0.5],
    floor: ['#000000', 1, 0, 0],
  },
  sky: [0.875, 0.884, 0.925],
};
/** How much a muscle that helps is lit. */
const HELPS = 0.4;
const FINISH_ORDER = Object.keys(NIGHT.finishes) as Finish[];
export const kindOf = (finish: Finish) =>
  finish === 'plate'
    ? KIND.turned
    : finish === 'ink' || finish === 'darkInk'
      ? KIND.printed
      : finish === 'floor'
        ? KIND.floor
        : KIND.plain;
const casts = ({ finish }: Thing) => kindOf(finish) === KIND.plain || kindOf(finish) === KIND.turned;

/** Blender's watts, which the lamps are written in, to light here. */
export const WATT = 0.25;

/** Muscles the model tells apart, with the rest of it before them. */
export const TINTS = 13;

export const linear = (hex: string) => new Color(hex).toArray() as [number, number, number];

export type Body = {
  vertices: number;
  count: number;
  scale: number;
  middle: readonly [number, number, number];
  position: Int16Array;
  normal: Int8Array;
  baked: Uint8Array;
  index: Uint16Array;
  bone: Uint8Array;
  weight: Uint8Array;
};
/** `assets/body/body.bin`, as `scripts/body-rig/export.py` lays it out. */
export function readBody(data: ArrayBuffer): Body {
  const head = new DataView(data);
  const [vertices, count] = [head.getUint32(0, true), head.getUint32(4, true)];
  const at = 24;
  const skin = at + vertices * 16 + Math.ceil((count * 2) / 4) * 4;
  return {
    vertices,
    count,
    scale: head.getFloat32(8, true),
    middle: [head.getFloat32(12, true), head.getFloat32(16, true), head.getFloat32(20, true)],
    position: new Int16Array(data, at, vertices * 4),
    normal: new Int8Array(data, at + vertices * 8, vertices * 4),
    baked: new Uint8Array(data, at + vertices * 12, vertices * 4),
    index: new Uint16Array(data, at + vertices * 16, count),
    bone: new Uint8Array(data, skin, vertices * 4),
    weight: new Uint8Array(data, skin + vertices * 4, vertices * 4),
  };
}

/** The first three rows of a matrix, `at` this far into `out`. */
function rows({ elements: e }: Matrix4, out: Float32Array, at: number) {
  for (let r = 0; r < 3; r++) {
    out[at + r * 4] = e[r];
    out[at + r * 4 + 1] = e[4 + r];
    out[at + r * 4 + 2] = e[8 + r];
    out[at + r * 4 + 3] = e[12 + r];
  }
}

/** Where each bone takes the body from how it's stored. */
export function boneRows({ bones }: Pick<Shoot, 'bones'>, { middle: [x, y, z], scale }: Body, out: Float32Array) {
  for (let i = 0; i < BONE_COUNT; i++) {
    rows(bones[i], out, i * 12);
    // From how the model is stored to its own size and place.
    for (let r = i * 12; r < i * 12 + 12; r += 4) {
      out[r + 3] += out[r] * x + out[r + 1] * y + out[r + 2] * z;
      for (let k = 0; k < 3; k++) out[r + k] *= scale;
    }
  }
}
export function placeRows(places: Matrix4[], out: Float32Array) {
  for (let i = 0; i < Math.min(places.length, PLACES); i++) rows(places[i], out, i * 12);
}

type Packed = { count: number; position: Float32Array; normal: Int16Array; print: Uint16Array; index: Uint32Array };
const packs = new WeakMap<BufferGeometry, Packed>();
/** A shape as it's sent to be drawn, made once. */
export function packed(geometry: BufferGeometry): Packed {
  let pack = packs.get(geometry);
  if (pack) return pack;
  const [position, normal, uv] = ['position', 'normal', 'uv'].map((name) => geometry.getAttribute(name));
  const { count } = position;
  pack = {
    count,
    position: new Float32Array(count * 3),
    normal: new Int16Array(count * 4),
    print: new Uint16Array(count * 2),
    index: geometry.index ? new Uint32Array(geometry.index.array) : Uint32Array.from({ length: count }, (_, i) => i),
  };
  for (let v = 0; v < count; v++) {
    for (let axis = 0; axis < 3; axis++) {
      pack.position[v * 3 + axis] = position.getComponent(v, axis);
      pack.normal[v * 4 + axis] = Math.round(normal.getComponent(v, axis) * 32767);
    }
    if (uv)
      for (let axis = 0; axis < 2; axis++) pack.print[v * 2 + axis] = Math.round(uv.getComponent(v, axis) * 65535);
  }
  packs.set(geometry, pack);
  return pack;
}

export type Gathered = {
  /** What each thing moves with, and those still on their way there. */
  places: Matrix4[];
  loose: { thing: Thing; place: number }[];
  /** How many of the points to draw are of what casts shadows, and of all there is. */
  points: { casting: number; all: number };
  position: Float32Array;
  normal: Int16Array;
  print: Uint16Array;
  which: Uint8Array;
  index: Uint32Array;
};
/** Everything but the lifter as one shape, what casts a shadow first. */
export function gather(all: Thing[], ink: Ink): Gathered {
  const order = [...all].sort((a, b) => Number(casts(b)) - Number(casts(a)));
  const places: Matrix4[] = [];
  const loose: Gathered['loose'] = [];
  const parts = order.flatMap((thing) => {
    let place = places.indexOf(thing.place);
    if (place < 0) place = places.push(thing.place) - 1;
    if (place >= PLACES) return [];
    if (thing.solid < 1) loose.push({ thing, place });
    return [{ thing, place, pack: packed(thing.geometry) }];
  });
  const vertices = parts.reduce((n, { pack }) => n + pack.count, 0);
  const position = new Float32Array(vertices * 3);
  const normal = new Int16Array(vertices * 4);
  const print = new Uint16Array(vertices * 2);
  const which = new Uint8Array(vertices * 4);
  const index = new Uint32Array(parts.reduce((n, { pack }) => n + pack.index.length, 0));
  let [v, i] = [0, 0];
  const points = { casting: 0, all: index.length };
  for (const { thing, place, pack } of parts) {
    position.set(pack.position, v * 3);
    normal.set(pack.normal, v * 4);
    if (thing.label) {
      // Its number's own cell. The sheet's rows run down.
      const cell = ink.labels.indexOf(thing.label);
      const wide = 65535 / ink.across;
      const tall = 65535 / Math.ceil(ink.labels.length / ink.across);
      for (let k = 0; k < pack.count; k++) {
        print[(v + k) * 2] = ((cell % ink.across) + pack.print[k * 2] / 65535) * wide;
        print[(v + k) * 2 + 1] = (Math.floor(cell / ink.across) + 1 - pack.print[k * 2 + 1] / 65535) * tall;
      }
    }
    const finish = FINISH_ORDER.indexOf(thing.finish);
    for (let k = 0; k < pack.count; k++) {
      which[(v + k) * 4] = place;
      which[(v + k) * 4 + 1] = finish;
    }
    for (let k = 0; k < pack.index.length; k++) index[i + k] = pack.index[k] + v;
    v += pack.count;
    i += pack.index.length;
    if (casts(thing)) points.casting = i;
  }
  return { places, loose, points, position, normal, print, which, index };
}

/** Each muscle's colour, and how lit it is. */
export function tintsOf(look: Look, glow: readonly number[]): Float32Array {
  const stops = [look.clay, look.help, look.hot].map(linear);
  return Float32Array.from({ length: TINTS * 4 }, (_, i) => {
    const lit = i < 4 ? 0 : glow[Math.floor(i / 4) - 1];
    if (i % 4 === 3) return lit;
    const [from, share] = lit < HELPS ? [0, lit / HELPS] : [1, (lit - HELPS) / (1 - HELPS)];
    return stops[from][i % 4] + (stops[from + 1][i % 4] - stops[from][i % 4]) * share;
  });
}
export function finishesOf(look: Look): Float32Array {
  const finishes = new Float32Array(FINISHES * 8);
  FINISH_ORDER.forEach((name, i) => {
    const [colour, rough, mirror, metal, under = 0] = look.finishes[name];
    finishes.set([...linear(colour), rough, mirror, under, metal, kindOf(name)], i * 8);
  });
  return finishes;
}

/** The two ways across a direction, level and up, even for one that's straight down. */
export function across(way: Vector3, level: Vector3, upright: Vector3) {
  level.crossVectors(way, Math.abs(way.z) > 0.95 ? upright.set(0, 1, 0) : upright.set(0, 0, 1)).normalize();
  upright.crossVectors(level, way);
}
/** The four rows that take a point of the room to a picture seen from `eye`. */
export function sees(
  out: Float32Array,
  i: number,
  eye: Vector3,
  x: Vector3,
  y: Vector3,
  z: Vector3,
  [fx, fy, ox, oy]: number[],
  near: number,
  far: number,
) {
  const [ex, ey, ez] = [-x.dot(eye), -y.dot(eye), -z.dot(eye)];
  const [a, b] = [(far + near) / (far - near), (-2 * far * near) / (far - near)];
  for (let k = 0; k < 4; k++) {
    const [px, py, pz] = k < 3 ? [x.getComponent(k), y.getComponent(k), z.getComponent(k)] : [ex, ey, ez];
    out[i + k] = fx * px + ox * pz;
    out[i + 4 + k] = fy * py + oy * pz;
    out[i + 8 + k] = a * pz + (k === 3 ? b : 0);
    out[i + 12 + k] = pz;
  }
}
