import { Color, Vector3, type BufferGeometry, type Matrix4 } from 'three';

import { BONE_COUNT } from '@/lib/motion/solver';
import { BLEED } from '@/lib/one/scenes';
import { STAGE } from '@/lib/one/camera';

import {
  ACROSS,
  addFragment,
  bodyFragment,
  bodyVertex,
  DOWN,
  FINISHES,
  KIND,
  LAMP,
  LIGHTS,
  PLACES,
  printFragment,
  shapeFragment,
  thingFragment,
  thingVertex,
  wholeVertex,
} from './shaders';
import type { Area, Finish, Light, Shoot, Thing } from './shoot';

/**
 * Draws a shoot as a photograph: the mean of many quick passes, each lit from another point of every lamp and seen from
 * another point of the lens, so shadows, focus and edges come out soft. Plain WebGL 2, with everything that isn't the
 * lifter in one draw, as on a phone each call has to be handed to another thread.
 */

/** The full picture's passes. Fewer do for one that's only seen in passing. */
export const PASSES = 64;
/** A point of the stage is this many pixels of a still. */
export const SHARP = 2;

/** The plates' numbers, white on nothing, each in a cell of its own twice as wide as it's tall. */
export type Ink = { pixels: Uint8Array; width: number; height: number; labels: string[]; across: number };

type Look = {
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
  /** What's seen in the small gaps between the muscles, where the page would show through. */
  crease: string;
  /** What's left of the picture at the foot of the stage, under the controls. */
  foot: number;
};

/** The working muscles are always burgundy here: they're turned to the accent as the picture is shown. */
const NIGHT: Look = {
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
  crease: '#0C0C0E',
  foot: 0.12,
};
const DAY: Look = {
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
  crease: '#28292E',
  foot: 1,
};
/** How much a muscle that helps is lit. */
const HELPS = 0.4;
const FINISH_ORDER = Object.keys(NIGHT.finishes) as Finish[];
const kindOf = (finish: Finish) =>
  finish === 'plate' ? KIND.turned : finish === 'ink' || finish === 'darkInk' ? KIND.printed : finish === 'floor' ? KIND.floor : KIND.plain;

/** Blender's watts, which the lamps are written in, to light here. */
const WATT = 0.25;
/** A lamp's shadows are this many pixels each way, and reach this far round the lifter's middle, in metres. */
const SHADOW = 1024;
const REACH = 1.5;
/** A gap this many points across or less is between muscles, and more is between limbs. */
const GAP = 7;
/** How far off a point of the sky is, and how many each pass takes. */
const SKY = 40;
const SKIES = 2;

const linear = (hex: string) => new Color(hex).toArray();
/** Points spread evenly over 0 to 1, however many are taken: a sequence of its own for each `base`. */
function halton(i: number, base: number) {
  let [f, r] = [1, 0];
  for (let n = i; n > 0; n = Math.floor(n / base)) {
    f /= base;
    r += f * (n % base);
  }
  return r;
}
/** The `n`th of a run of points spread evenly over a square; each `run` starts elsewhere in it. */
const spread = (n: number, run: number): [number, number] => [(0.5 + n * 0.7548776662 + run * 0.37) % 1, (0.5 + n * 0.5698402910 + run * 0.61) % 1];

type Body = {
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
function readBody(data: ArrayBuffer): Body {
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

type Packed = { count: number; position: Float32Array; normal: Int16Array; print: Uint16Array; index: Uint32Array };
const packs = new WeakMap<BufferGeometry, Packed>();
/** A shape as it's sent to be drawn, made once. */
function packed(geometry: BufferGeometry): Packed {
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
    if (uv) for (let axis = 0; axis < 2; axis++) pack.print[v * 2 + axis] = Math.round(uv.getComponent(v, axis) * 65535);
  }
  packs.set(geometry, pack);
  return pack;
}

export type Studio = ReturnType<typeof createStudio>;

export function createStudio(gl: WebGL2RenderingContext, model: ArrayBuffer, ink: Ink) {
  // Asked for once each: on a phone they come from the other side of a bridge.
  const {
    ARRAY_BUFFER, BLEND, BYTE, CLAMP_TO_EDGE, COLOR_ATTACHMENT0, COLOR_ATTACHMENT1, COLOR_ATTACHMENT2, COLOR_BUFFER_BIT, COMPILE_STATUS, DEPTH_ATTACHMENT,
    DEPTH_BUFFER_BIT, DEPTH_COMPONENT, DEPTH_COMPONENT24, DEPTH_TEST, DYNAMIC_DRAW, ELEMENT_ARRAY_BUFFER, FLOAT, FRAGMENT_SHADER, FRAMEBUFFER,
    FRAMEBUFFER_COMPLETE, HALF_FLOAT, LEQUAL, LINEAR, LINK_STATUS, NEAREST, ONE, POLYGON_OFFSET_FILL, R16F, RED, RENDERBUFFER, RGBA, RGBA16F, RGBA8, SHORT,
    STATIC_DRAW, TEXTURE0, TEXTURE_2D, TEXTURE_MAG_FILTER, TEXTURE_MIN_FILTER, TEXTURE_WRAP_S, TEXTURE_WRAP_T, TRIANGLES, UNSIGNED_BYTE,
    UNSIGNED_INT, UNSIGNED_SHORT, VERTEX_SHADER,
  } = gl;

  /** What lets go of everything made here, one by one. */
  const letGo: (() => void)[] = [];

  // ---- Its programs. What each asks for is only looked up once they've had time to be made, as that waits for them.

  function program(vertex: string, fragment: string) {
    const made = gl.createProgram();
    const shaders = [
      [VERTEX_SHADER, vertex],
      [FRAGMENT_SHADER, fragment],
    ].map(([type, code]) => {
      const shader = gl.createShader(type as number)!;
      gl.shaderSource(shader, code as string);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
      return shader;
    });
    gl.linkProgram(made);
    letGo.push(() => {
      shaders.forEach((shader) => gl.deleteShader(shader));
      gl.deleteProgram(made);
    });
    return { made, shaders, at: {} as Record<string, WebGLUniformLocation | null> };
  }
  const tints = 13;
  const programs = {
    body: program(bodyVertex(BONE_COUNT, tints, false), bodyFragment),
    things: program(thingVertex(false), thingFragment),
    bodyShape: program(bodyVertex(BONE_COUNT, tints, true), shapeFragment),
    thingShape: program(thingVertex(true), shapeFragment),
    add: program(wholeVertex, addFragment),
    print: program(wholeVertex, printFragment),
  };
  const asks: Record<keyof typeof programs, string[]> = {
    body: ['view', 'bones', 'tints', 'clay', 'room', 'lamps', 'shade'],
    things: ['view', 'places', 'finishes', 'room', 'lamps', 'shade', 'ink'],
    bodyShape: ['view', 'bones'],
    thingShape: ['view', 'places'],
    add: ['near', 'far', 'shade'],
    print: ['film', 'behind', 'ground', 'part', 'fade', 'gap'],
  };
  const UNIT = { shade: 0, near: 1, far: 2, ground: 3, nearSum: 4, farSum: 5, groundSum: 6, ink: 7, paper: 8 };

  function texture(unit: number, filter: number) {
    const made = gl.createTexture();
    letGo.push(() => gl.deleteTexture(made));
    gl.activeTexture(TEXTURE0 + unit);
    gl.bindTexture(TEXTURE_2D, made);
    gl.texParameteri(TEXTURE_2D, TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(TEXTURE_2D, TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(TEXTURE_2D, TEXTURE_WRAP_S, CLAMP_TO_EDGE);
    gl.texParameteri(TEXTURE_2D, TEXTURE_WRAP_T, CLAMP_TO_EDGE);
    return made;
  }
  function vertexArray(set: () => void) {
    const made = gl.createVertexArray();
    letGo.push(() => gl.deleteVertexArray(made));
    gl.bindVertexArray(made);
    set();
    gl.bindVertexArray(null);
    return made;
  }
  function buffer() {
    const made = gl.createBuffer();
    letGo.push(() => gl.deleteBuffer(made));
    return made;
  }
  function framebuffer() {
    const made = gl.createFramebuffer();
    letGo.push(() => gl.deleteFramebuffer(made));
    return made;
  }
  /** One of a shape's attributes, from a buffer of its own. */
  function attribute(at: number, size: number, type: number, normalized: boolean, data?: ArrayBufferView) {
    const own = buffer();
    gl.bindBuffer(ARRAY_BUFFER, own);
    if (data) gl.bufferData(ARRAY_BUFFER, data, STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, type, normalized, 0, 0);
    return own;
  }

  // ---- The lifter, the things round them, and a sheet that covers the picture.

  const body = readBody(model);
  const bodyArray = vertexArray(() => {
    attribute(0, 4, SHORT, true, body.position);
    attribute(1, 4, BYTE, true, body.normal);
    attribute(2, 4, UNSIGNED_BYTE, true, body.baked);
    attribute(3, 4, UNSIGNED_BYTE, false, body.bone);
    attribute(4, 4, UNSIGNED_BYTE, true, body.weight);
    gl.bindBuffer(ELEMENT_ARRAY_BUFFER, buffer());
    gl.bufferData(ELEMENT_ARRAY_BUFFER, body.index, STATIC_DRAW);
  });
  let things = { position: null, normal: null, print: null, which: null, index: null } as unknown as Record<
    'position' | 'normal' | 'print' | 'which' | 'index',
    WebGLBuffer
  >;
  const thingArray = vertexArray(() => {
    things = {
      position: attribute(0, 3, FLOAT, false),
      normal: attribute(1, 4, SHORT, true),
      print: attribute(2, 2, UNSIGNED_SHORT, true),
      which: attribute(3, 4, UNSIGNED_BYTE, false),
      index: buffer(),
    };
    gl.bindBuffer(ELEMENT_ARRAY_BUFFER, things.index);
  });
  const wholeArray = vertexArray(() => attribute(0, 2, FLOAT, false, new Float32Array([-1, -1, 3, -1, -1, 3])));

  // ---- What it draws on: the shadows, one pass, their sum, and the picture.

  const shadeTexture = texture(UNIT.shade, NEAREST);
  gl.texImage2D(TEXTURE_2D, 0, DEPTH_COMPONENT24, ACROSS * SHADOW, DOWN * SHADOW, 0, DEPTH_COMPONENT, UNSIGNED_INT, null);
  const shade = framebuffer();
  gl.bindFramebuffer(FRAMEBUFFER, shade);
  gl.framebufferTexture2D(FRAMEBUFFER, DEPTH_ATTACHMENT, TEXTURE_2D, shadeTexture, 0);
  // Drawn to once before a shader that names it will run.
  gl.clear(DEPTH_BUFFER_BIT);

  // What's in front of the number, what's behind it, and by day the shadow on the floor.
  const onceTextures = [UNIT.near, UNIT.far, UNIT.ground].map((unit) => texture(unit, NEAREST));
  const sumTextures = [UNIT.nearSum, UNIT.farSum, UNIT.groundSum].map((unit) => texture(unit, NEAREST));
  const [once, sum, paper] = [framebuffer(), framebuffer(), framebuffer()];
  const depth = gl.createRenderbuffer();
  letGo.push(() => gl.deleteRenderbuffer(depth));
  const paperTexture = texture(UNIT.paper, NEAREST);
  texture(UNIT.ink, LINEAR);
  gl.texImage2D(TEXTURE_2D, 0, RGBA8, ink.width, ink.height, 0, RGBA, UNSIGNED_BYTE, ink.pixels);

  let filmSize = { width: 0, height: 0 };
  /** The part of the stage the film has. */
  let framed: Area = { x: 0, y: 0, width: 0, height: 0 };
  /** What's printed of it: the rows in front of the number, and under them those behind it. */
  let parts: { top: number; foot: number }[] = [];
  let paperSize = { width: 0, height: 0 };
  let pixels = new Uint8Array(0);
  function sizeFilm(width: number, height: number) {
    if (filmSize.width === width && filmSize.height === height) return;
    filmSize = { width, height };
    [...onceTextures, ...sumTextures].forEach((made, i) => {
      gl.activeTexture(TEXTURE0 + UNIT.near + i);
      gl.bindTexture(TEXTURE_2D, made);
      const [inside, outside] = i % 3 === 2 ? [R16F, RED] : [RGBA16F, RGBA];
      gl.texImage2D(TEXTURE_2D, 0, inside, width, height, 0, outside, HALF_FLOAT, null);
    });
    gl.bindRenderbuffer(RENDERBUFFER, depth);
    gl.renderbufferStorage(RENDERBUFFER, DEPTH_COMPONENT24, width, height);
    const attached = [COLOR_ATTACHMENT0, COLOR_ATTACHMENT1, COLOR_ATTACHMENT2];
    for (const [frame, films] of [[once, onceTextures], [sum, sumTextures]] as const) {
      gl.bindFramebuffer(FRAMEBUFFER, frame);
      films.forEach((made, i) => gl.framebufferTexture2D(FRAMEBUFFER, attached[i], TEXTURE_2D, made, 0));
      if (frame === once) gl.framebufferRenderbuffer(FRAMEBUFFER, DEPTH_ATTACHMENT, RENDERBUFFER, depth);
      gl.drawBuffers(attached);
    }
  }
  function sizePaper(width: number, height: number) {
    if (paperSize.width === width && paperSize.height === height) return;
    paperSize = { width, height };
    gl.activeTexture(TEXTURE0 + UNIT.paper);
    gl.bindTexture(TEXTURE_2D, paperTexture);
    gl.texImage2D(TEXTURE_2D, 0, RGBA8, width, height, 0, RGBA, UNSIGNED_BYTE, null);
    gl.bindFramebuffer(FRAMEBUFFER, paper);
    gl.framebufferTexture2D(FRAMEBUFFER, COLOR_ATTACHMENT0, TEXTURE_2D, paperTexture, 0);
  }

  gl.enable(DEPTH_TEST);
  gl.depthFunc(LEQUAL);
  gl.polygonOffset(2, 4);
  gl.blendFunc(ONE, ONE);
  gl.clearColor(0, 0, 0, 0);

  // ---- The shoot, and what's sent of it.

  let shoot: Shoot | null = null;
  let look = NIGHT;
  let lights: Light[] = [];
  let places: Matrix4[] = [];
  let loose: { thing: Thing; place: number }[] = [];
  /** How many of the points to draw are of what casts shadows, and of all there is. */
  let points = { casting: 0, all: 0 };
  const boneRows = new Float32Array(BONE_COUNT * 12);
  const placeRows = new Float32Array(PLACES * 12);
  const view = new Float32Array(16);
  const room = new Float32Array(16);
  const lamps = new Float32Array(LIGHTS * LAMP * 4);

  function send(name: keyof typeof programs, uniform: string, values: Float32Array) {
    gl.uniform4fv(programs[name].at[uniform], values);
  }

  /** Everything but the lifter as one shape, what casts a shadow first. */
  function gather(all: Thing[]) {
    const order = [...all].sort((a, b) => Number(casts(b)) - Number(casts(a)));
    places = [];
    loose = [];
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
    points = { casting: 0, all: index.length };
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
    for (const [name, data] of Object.entries({ position, normal, print, which })) {
      gl.bindBuffer(ARRAY_BUFFER, things[name as keyof typeof things]);
      gl.bufferData(ARRAY_BUFFER, data, DYNAMIC_DRAW);
    }
    gl.bindVertexArray(thingArray);
    gl.bufferData(ELEMENT_ARRAY_BUFFER, index, DYNAMIC_DRAW);
    gl.bindVertexArray(null);
  }
  const casts = (thing: Thing) => kindOf(thing.finish) === KIND.plain || kindOf(thing.finish) === KIND.turned;

  function sendPlaces(n: number) {
    places.forEach((place, i) => i < PLACES && rows(place, placeRows, i * 12));
    // One still on its way is there in as many of the passes as it's solid.
    for (const { thing, place } of loose) if ((0.5 + n * 0.618034) % 1 >= thing.solid) placeRows.fill(0, place * 12, place * 12 + 12);
    for (const name of ['things', 'thingShape'] as const) {
      gl.useProgram(programs[name].made);
      send(name, 'places', placeRows);
    }
  }

  const [at, ahead, side, top, point, to, right, up] = Array.from({ length: 8 }, () => new Vector3());
  /** The two ways across a direction, level and up, even for one that's straight down. */
  function across(way: Vector3, level: Vector3, upright: Vector3) {
    level.crossVectors(way, Math.abs(way.z) > 0.95 ? upright.set(0, 1, 0) : upright.set(0, 0, 1)).normalize();
    upright.crossVectors(level, way);
  }
  /** The four rows that take a point of the room to a picture seen from `eye`. */
  function sees(out: Float32Array, i: number, eye: Vector3, x: Vector3, y: Vector3, z: Vector3, [fx, fy, ox, oy]: number[], near: number, far: number) {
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

  function lamp(i: number, power: readonly number[], tan: number, half: number, glossy: number) {
    const k = i * LAMP * 4;
    lamps.set([point.x, point.y, point.z, glossy, ahead.x, ahead.y, ahead.z, tan, power[0], power[1], power[2], 1 / (tan - half)], k);
    lamps.set([i % ACROSS, Math.floor(i / ACROSS), 0, 0], k + 12);
    // Its shadows, from this point of it.
    to.subVectors(shoot!.middle, point);
    const distance = to.length();
    to.divideScalar(distance);
    across(to, side, top);
    const f = 1 / Math.tan(Math.min(1.25, Math.asin(Math.min(0.95, REACH / distance))));
    sees(lamps, k + 16, point, side, top, to, [f, f, 0, 0], Math.max(0.15, distance - 2), distance + 2.4);
  }

  /** Light number `n`: another point of each lamp, and by day of the sky. */
  function light(n: number) {
    lights.forEach((l, i) => {
      at.set(...l.at);
      ahead.set(...l.aim).sub(at).normalize();
      across(ahead, side, top);
      const [x, y] = spread(n, i);
      point
        .copy(at)
        .addScaledVector(side, (x - 0.5) * l.size[0])
        .addScaledVector(top, (y - 0.5) * l.size[1]);
      const half = (l.spread * Math.PI) / 360;
      lamp(i, linear(l.colour ?? '#FFFFFF').map((c) => c * l.power * WATT), Math.tan(half), half, 1);
    });
    if (look.sky[1] === 0) return lights.length;
    for (let s = 0; s < SKIES; s++) {
      const [z, round] = spread(n * SKIES + s, 3);
      const turn = round * Math.PI * 2;
      const out = Math.sqrt(1 - z * z);
      ahead.set(-Math.cos(turn) * out, -Math.sin(turn) * out, -z);
      point.copy(shoot!.middle).addScaledVector(ahead, -SKY);
      const each = ((2 * Math.PI) / SKIES) * SKY * SKY;
      lamp(lights.length + s, look.sky.map((c) => c * each), 1000, 0, 0);
    }
    return lights.length + SKIES;
  }

  const own = {
    /** Whether its shaders are made; the first call waits for them, so give them a moment. Null when this phone can't. */
    ready() {
      for (const [name, asked] of Object.entries(asks) as [keyof typeof programs, string[]][]) {
        const { made, shaders, at: found } = programs[name];
        if (!gl.getProgramParameter(made, LINK_STATUS)) {
          const why = shaders.map((s) => (gl.getShaderParameter(s, COMPILE_STATUS) ? '' : gl.getShaderInfoLog(s))).join('');
          return `${name}: ${why || gl.getProgramInfoLog(made)}`;
        }
        for (const uniform of asked) found[uniform] = gl.getUniformLocation(made, uniform);
      }
      const units: [keyof typeof programs, string, number][] = [
        ['body', 'shade', UNIT.shade],
        ['things', 'shade', UNIT.shade],
        ['things', 'ink', UNIT.ink],
        ['add', 'near', UNIT.near],
        ['add', 'far', UNIT.far],
        ['add', 'shade', UNIT.ground],
        ['print', 'ground', UNIT.groundSum],
      ];
      for (const [name, uniform, unit] of units) {
        gl.useProgram(programs[name].made);
        gl.uniform1i(programs[name].at[uniform], unit);
      }
      sizeFilm(8, 8);
      gl.bindFramebuffer(FRAMEBUFFER, sum);
      return gl.checkFramebufferStatus(FRAMEBUFFER) === FRAMEBUFFER_COMPLETE ? null : 'no float pictures';
    },

    /** What to take pictures of, by night or by day. After its plates change, it's shown again. */
    show(next: Shoot, dark: boolean) {
      shoot = next;
      look = dark ? NIGHT : DAY;
      lights = shoot.lights[dark ? 'night' : 'day'];
      gather(shoot.things);
      const stops = [look.clay, look.help, look.hot].map(linear);
      const tint = Float32Array.from({ length: tints * 4 }, (_, i) => {
        const glow = i < 4 ? 0 : shoot!.glow[Math.floor(i / 4) - 1];
        if (i % 4 === 3) return glow;
        const [from, share] = glow < HELPS ? [0, glow / HELPS] : [1, (glow - HELPS) / (1 - HELPS)];
        return stops[from][i % 4] + (stops[from + 1][i % 4] - stops[from][i % 4]) * share;
      });
      const finishes = new Float32Array(FINISHES * 8);
      FINISH_ORDER.forEach((name, i) => {
        const [colour, rough, mirror, metal, under = 0] = look.finishes[name];
        finishes.set([...linear(colour), rough, mirror, under, metal, kindOf(name)], i * 8);
      });
      gl.useProgram(programs.body.made);
      send('body', 'tints', tint);
      send('body', 'clay', Float32Array.from(look.skin));
      gl.useProgram(programs.things.made);
      send('things', 'finishes', finishes);
    },

    /** A new picture, `sharp` pixels to a point of the stage: of all of it, or of what's in front of the number in one area. */
    start(sharp: number, dark: boolean, area?: Area) {
      const { near, far } = shoot!.rows;
      const [top, foot] = [Math.min(near.top, far.top), Math.max(near.foot, far.foot)];
      framed = area ?? { x: -BLEED, y: top, width: STAGE.width + 2 * BLEED, height: foot - top };
      parts = area ? [{ top: area.y, foot: area.y + area.height }] : [near, far];
      sizeFilm(Math.round(framed.width * sharp), Math.round(framed.height * sharp));
      gl.bindFramebuffer(FRAMEBUFFER, sum);
      gl.clear(COLOR_BUFFER_BIT);
      look = dark ? NIGHT : DAY;
    },

    /** Sends where everything is since the shoot was last posed. */
    posed() {
      for (let i = 0; i < BONE_COUNT; i++) {
        rows(shoot!.bones[i], boneRows, i * 12);
        // From how the model is stored to its own size and place.
        for (let r = i * 12; r < i * 12 + 12; r += 4) {
          const [x, y, z] = body.middle;
          boneRows[r + 3] += boneRows[r] * x + boneRows[r + 1] * y + boneRows[r + 2] * z;
          for (let k = 0; k < 3; k++) boneRows[r + k] *= body.scale;
        }
      }
      for (const name of ['body', 'bodyShape'] as const) {
        gl.useProgram(programs[name].made);
        send(name, 'bones', boneRows);
      }
      sendPlaces(0);
    },

    /** One pass more, the `n`th. */
    pass(n: number) {
      const { camera, sheet, floor } = shoot!;
      if (loose.length > 0) sendPlaces(n);
      const count = light(n);

      gl.bindFramebuffer(FRAMEBUFFER, shade);
      gl.clear(DEPTH_BUFFER_BIT);
      gl.enable(POLYGON_OFFSET_FILL);
      for (const name of ['bodyShape', 'thingShape'] as const) {
        gl.useProgram(programs[name].made);
        gl.bindVertexArray(name === 'bodyShape' ? bodyArray : thingArray);
        for (let i = 0; i < count; i++) {
          gl.viewport((i % ACROSS) * SHADOW, Math.floor(i / ACROSS) * SHADOW, SHADOW, SHADOW);
          send(name, 'view', lamps.slice((i * LAMP + 4) * 4, (i * LAMP + 8) * 4));
          if (name === 'bodyShape') gl.drawElements(TRIANGLES, body.count, UNSIGNED_SHORT, 0);
          else gl.drawElements(TRIANGLES, points.casting, UNSIGNED_INT, 0);
        }
      }
      gl.disable(POLYGON_OFFSET_FILL);

      // The eye, somewhere on the lens. What's in focus stays put.
      const u = (base: number, offset = 0) => (halton(n + 1, base) + offset) % 1;
      const half = Math.tan((camera.fov * Math.PI) / 360);
      const lens = 0.012 / half / (2 * camera.stop);
      const [turn, out] = [u(3, 0.2) * Math.PI * 2, Math.sqrt(u(2, 0.4)) * lens];
      const [dx, dy] = [Math.cos(turn) * out, Math.sin(turn) * out];
      at.set(...camera.eye);
      ahead.set(...camera.look).sub(at).normalize();
      across(ahead, right, up);
      at.addScaledVector(right, dx).addScaledVector(up, dy);
      const focal = STAGE.height / 2 / half;
      const { width: wide, height: tall } = framed;
      const middle = [STAGE.width / 2 + camera.shift[0] * STAGE.width, STAGE.height / 2 - camera.shift[1] * STAGE.height];
      const [fx, fy] = [(2 * focal) / wide, (2 * focal) / tall];
      const ox = (fx * dx) / camera.focus + (2 * (middle[0] - framed.x)) / wide - 1 + ((u(5) - 0.5) * 2.2) / filmSize.width;
      const oy = (fy * dy) / camera.focus + 1 - (2 * (middle[1] - framed.y)) / tall + ((u(7) - 0.5) * 2.2) / filmSize.height;
      sees(view, 0, at, right, up, ahead, [fx, fy, ox, oy], 0.05, 14);
      room.set([at.x, at.y, at.z, count, ...sheet, ...look.sky, look.sky[1] > 0 ? 1 : 0, floor.x, floor.y, floor.r, 0]);

      gl.bindFramebuffer(FRAMEBUFFER, once);
      gl.viewport(0, 0, filmSize.width, filmSize.height);
      gl.clear(COLOR_BUFFER_BIT | DEPTH_BUFFER_BIT);
      for (const name of ['body', 'things'] as const) {
        gl.useProgram(programs[name].made);
        send(name, 'view', view);
        send(name, 'room', room);
        send(name, 'lamps', lamps);
        gl.bindVertexArray(name === 'body' ? bodyArray : thingArray);
        if (name === 'body') gl.drawElements(TRIANGLES, body.count, UNSIGNED_SHORT, 0);
        else gl.drawElements(TRIANGLES, points.all, UNSIGNED_INT, 0);
      }

      gl.bindFramebuffer(FRAMEBUFFER, sum);
      gl.disable(DEPTH_TEST);
      gl.enable(BLEND);
      gl.useProgram(programs.add.made);
      gl.bindVertexArray(wholeArray);
      gl.drawArrays(TRIANGLES, 0, 3);
      gl.disable(BLEND);
      gl.enable(DEPTH_TEST);
    },

    /** Makes the picture of the passes so far, and gives its width in pixels. Read it a moment later, once it's done. */
    print(passes: number): number {
      const { width } = filmSize;
      const sharp = width / framed.width;
      const tall = parts.map(({ top, foot }) => Math.round((foot - top) * sharp));
      const on = (y: number) => 1 - (y - framed.y) / framed.height;
      sizePaper(width, tall.reduce((sum, rows) => sum + rows));
      gl.bindFramebuffer(FRAMEBUFFER, paper);
      gl.disable(DEPTH_TEST);
      gl.useProgram(programs.print.made);
      gl.bindVertexArray(wholeArray);
      const { at: ask } = programs.print;
      // It goes dark under the controls.
      gl.uniform4f(ask.gap, ...(linear(look.crease) as [number, number, number]), GAP * sharp);
      parts.forEach(({ top, foot }, i) => {
        // By day the first one has the floor's shadow in it.
        gl.uniform4f(ask.fade, look.foot, on(STAGE.height * 0.94), on(STAGE.height * 0.66), i === 0 && look.sky[1] > 0 ? 1 : 0);
        gl.viewport(0, i === 0 ? 0 : tall[0], width, tall[i]);
        gl.uniform1i(ask.film, i === 0 ? UNIT.nearSum : UNIT.farSum);
        gl.uniform1i(ask.behind, i === 0 ? UNIT.farSum : UNIT.nearSum);
        gl.uniform4f(ask.part, 1 / passes, on(top), on(foot), 0);
        gl.drawArrays(TRIANGLES, 0, 3);
      });
      gl.enable(DEPTH_TEST);
      return width;
    },

    /** The last picture's pixels, in the same bytes each time. Waits for everything before it to be drawn. */
    read(): Uint8Array<ArrayBuffer> {
      const size = paperSize.width * paperSize.height * 4;
      if (pixels.length !== size) pixels = new Uint8Array(size);
      gl.bindFramebuffer(FRAMEBUFFER, paper);
      gl.readPixels(0, 0, paperSize.width, paperSize.height, RGBA, UNSIGNED_BYTE, pixels);
      return pixels;
    },

    /** Waits for everything so far to be drawn. */
    wait() {
      gl.bindFramebuffer(FRAMEBUFFER, paper);
      gl.readPixels(0, 0, 1, 1, RGBA, UNSIGNED_BYTE, new Uint8Array(4));
    },

    /** Lets go of everything it made. It's no use after this. */
    dispose() {
      for (const free of letGo.splice(0)) free();
    },
  };
  return own;
}
