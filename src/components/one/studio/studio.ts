import { Vector3 } from 'three';

import { BONE_COUNT } from '@/lib/motion/solver';
import { STAGE } from '@/lib/one/camera';
import { BLEED } from '@/lib/one/scenes';

import { createBench } from './bench';
import { across, boneRows, DAY, finishesOf, gather, linear, NIGHT, placeRows, readBody, sees, TINTS, tintsOf, WATT, type Gathered, type Ink } from './kit';
import {
  ACROSS,
  addFragment,
  bodyFragment,
  bodyVertex,
  DOWN,
  LAMP,
  LIGHTS,
  PLACES,
  printFragment,
  shapeFragment,
  thingFragment,
  thingVertex,
  wholeVertex,
} from './shaders';
import type { Area, Light, Shoot } from './shoot';

/**
 * Draws a shoot as a photograph: the mean of many quick passes, each lit from another point of every lamp and seen from
 * another point of the lens, so shadows, focus and edges come out soft. Plain WebGL 2, with everything that isn't the
 * lifter in one draw, as on a phone each call has to be handed to another thread.
 */

/** The full picture's passes. Fewer do for one that's only seen in passing. */
export const PASSES = 64;
/** A point of the stage is this many pixels of a still. */
export const SHARP = 2;

/** What's seen in the small gaps between the muscles, where the page would show through. */
const CREASE = { night: '#0C0C0E', day: '#28292E' };
/** What's left of the picture at the foot of the stage, under the controls. */
const FOOT = { night: 0.12, day: 1 };

/** A lamp's shadows are this many pixels each way, and reach this far round the lifter's middle, in metres. */
const SHADOW = 1024;
const REACH = 1.5;
/** A gap this many points across or less is between muscles, and more is between limbs. */
const GAP = 7;
/** How far off a point of the sky is, and how many each pass takes. */
const SKY = 40;
const SKIES = 2;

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

export type Studio = ReturnType<typeof createStudio>;

export function createStudio(gl: WebGL2RenderingContext, model: ArrayBuffer, ink: Ink) {
  const bench = createBench(gl);
  const { program, texture, framebuffer } = bench;
  const {
    BLEND, COLOR_ATTACHMENT0, COLOR_ATTACHMENT1, COLOR_ATTACHMENT2, COLOR_BUFFER_BIT, DEPTH_ATTACHMENT, DEPTH_BUFFER_BIT, DEPTH_COMPONENT24, DEPTH_TEST,
    FRAMEBUFFER, FRAMEBUFFER_COMPLETE, HALF_FLOAT, LEQUAL, LINEAR, NEAREST, ONE, POLYGON_OFFSET_FILL, R16F, RED, RENDERBUFFER, RGBA, RGBA16F, RGBA8,
    TEXTURE0, TEXTURE_2D, TRIANGLES, UNSIGNED_BYTE, UNSIGNED_INT, UNSIGNED_SHORT,
  } = bench.GL;

  const programs = {
    body: program(bodyVertex(BONE_COUNT, TINTS, false), bodyFragment),
    things: program(thingVertex(false), thingFragment),
    bodyShape: program(bodyVertex(BONE_COUNT, TINTS, true), shapeFragment),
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

  // ---- The lifter, the things round them, and a sheet that covers the picture.

  const body = readBody(model);
  const bodyArray = bench.lifter(body);
  const things = bench.things();
  const wholeArray = bench.sheet();

  // ---- What it draws on: the shadows, one pass, their sum, and the picture.

  const shade = bench.shades(UNIT.shade, ACROSS * SHADOW, DOWN * SHADOW);

  // What's in front of the number, what's behind it, and by day the shadow on the floor.
  const onceTextures = [UNIT.near, UNIT.far, UNIT.ground].map((unit) => texture(unit, NEAREST));
  const sumTextures = [UNIT.nearSum, UNIT.farSum, UNIT.groundSum].map((unit) => texture(unit, NEAREST));
  const [once, sum, paper] = [framebuffer(), framebuffer(), framebuffer()];
  const depth = bench.depthbuffer();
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
  let all: Gathered = gather([], ink);
  const bones = new Float32Array(BONE_COUNT * 12);
  const places = new Float32Array(PLACES * 12);
  const view = new Float32Array(16);
  const room = new Float32Array(16);
  const lamps = new Float32Array(LIGHTS * LAMP * 4);

  function send(name: keyof typeof programs, uniform: string, values: Float32Array) {
    gl.uniform4fv(programs[name].at[uniform], values);
  }

  function sendPlaces(n: number) {
    placeRows(all.places, places);
    // One still on its way is there in as many of the passes as it's solid.
    for (const { thing, place } of all.loose) if ((0.5 + n * 0.618034) % 1 >= thing.solid) places.fill(0, place * 12, place * 12 + 12);
    for (const name of ['things', 'thingShape'] as const) {
      gl.useProgram(programs[name].made);
      send(name, 'places', places);
    }
  }

  const [at, ahead, side, top, point, to, right, up] = Array.from({ length: 8 }, () => new Vector3());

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
      const problem = bench.ready(programs, asks);
      if (problem) return problem;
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
      all = gather(shoot.things, ink);
      things.send(all);
      gl.useProgram(programs.body.made);
      send('body', 'tints', tintsOf(look, shoot.glow));
      send('body', 'clay', Float32Array.from(look.skin));
      gl.useProgram(programs.things.made);
      send('things', 'finishes', finishesOf(look));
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
      boneRows(shoot!, body, bones);
      for (const name of ['body', 'bodyShape'] as const) {
        gl.useProgram(programs[name].made);
        send(name, 'bones', bones);
      }
      sendPlaces(0);
    },

    /** One pass more, the `n`th. */
    pass(n: number) {
      const { camera, sheet, floor } = shoot!;
      if (all.loose.length > 0) sendPlaces(n);
      const count = light(n);

      gl.bindFramebuffer(FRAMEBUFFER, shade);
      gl.clear(DEPTH_BUFFER_BIT);
      gl.enable(POLYGON_OFFSET_FILL);
      for (const name of ['bodyShape', 'thingShape'] as const) {
        gl.useProgram(programs[name].made);
        gl.bindVertexArray(name === 'bodyShape' ? bodyArray : things.array);
        for (let i = 0; i < count; i++) {
          gl.viewport((i % ACROSS) * SHADOW, Math.floor(i / ACROSS) * SHADOW, SHADOW, SHADOW);
          send(name, 'view', lamps.slice((i * LAMP + 4) * 4, (i * LAMP + 8) * 4));
          if (name === 'bodyShape') gl.drawElements(TRIANGLES, body.count, UNSIGNED_SHORT, 0);
          else if (all.points.casting > 0) gl.drawElements(TRIANGLES, all.points.casting, UNSIGNED_INT, 0);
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
        gl.bindVertexArray(name === 'body' ? bodyArray : things.array);
        if (name === 'body') gl.drawElements(TRIANGLES, body.count, UNSIGNED_SHORT, 0);
        else if (all.points.all > 0) gl.drawElements(TRIANGLES, all.points.all, UNSIGNED_INT, 0);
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
      const time = look.sky[1] > 0 ? 'day' : 'night';
      gl.uniform4f(ask.gap, ...linear(CREASE[time]), GAP * sharp);
      parts.forEach(({ top, foot }, i) => {
        // By day the first one has the floor's shadow in it.
        gl.uniform4f(ask.fade, FOOT[time], on(STAGE.height * 0.94), on(STAGE.height * 0.66), i === 0 && time === 'day' ? 1 : 0);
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
    dispose: bench.dispose,
  };
  return own;
}
