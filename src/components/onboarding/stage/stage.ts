import { at, COUNT, MOVERS, SCENE, SIZE } from '@/lib/onboarding/pieces';

import { attributes, lightFragment, pieceFragment, pieceVertex, sheetVertex, softenFragment, STRIDE, wallFragment } from './shaders';
import { shapeOf } from './shape';

/** The graphics library's own names. The animation thread has these with it, and asks nothing for them. */
const GL = {
  TRIANGLES: 4,
  DEPTH_BUFFER_BIT: 256,
  COLOR_BUFFER_BIT: 16384,
  LESS: 513,
  LEQUAL: 515,
  FRONT: 1028,
  BACK: 1029,
  CULL_FACE: 2884,
  DEPTH_TEST: 2929,
  SCISSOR_TEST: 3089,
  TEXTURE_2D: 3553,
  UNSIGNED_SHORT: 5123,
  FLOAT: 5126,
  TEXTURE0: 33984,
  TEXTURE1: 33985,
  ARRAY_BUFFER: 34962,
  DYNAMIC_DRAW: 35048,
  FRAMEBUFFER: 36160,
} as const;

/** Something the graphics library made, as the animation thread can hold it. */
type Made = { id: number };
type Program = { made: Made; at: Record<string, Made> };
type Target = { frame: Made; texture: Made; depth: Made | null; width: number; height: number };
type Shape = { made: Made; count: number };

/** Everything there is to draw with, once it's set up. */
export type Stage = {
  /** The screen in points, and what's drawn on in pixels. */
  screen: { width: number; height: number };
  pixels: { width: number; height: number };
  piece: Program;
  light: Program;
  wall: Program;
  soften: Program;
  shapes: Record<Cut, Shape>;
  sheet: Made;
  each: Made;
  buffers: Made[];
  near: readonly [Target, Target];
  wide: readonly [Target, Target];
};

/**
 * How finely the shape is cut: a plate is round, a slab and a bar have round corners, and for the light alone it's enough
 * that they're there.
 */
const cuts = { plate: { ring: 64, edge: 4 }, slab: { ring: 24, edge: 7 }, light: { ring: 16, edge: 2 }, moving: { ring: 40, edge: 2 }, block: { ring: 16, edge: 5 } };
export type Cut = keyof typeof cuts;
/** Pixels to a point in the two pictures the glow is blurred in. */
const NEAR = 1;
const WIDE = 0.375;

type Gl = WebGL2RenderingContext;

/** Sets up what draws the pieces. `own` gives something just made as the animation thread can have it. */
export function setUp(gl: Gl, screen: Stage['screen'], own: (made: unknown) => Made): Stage {
  const build = (vertex: string, fragment: string): Program => {
    const program = gl.createProgram();
    const shaders = [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const;
    for (const [kind, source] of shaders) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'A shader can’t be read');
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Shaders don’t fit');
    const names = new Set([...(vertex + fragment).matchAll(/^uniform \w+ (.+);$/gm)].flatMap(([, all]) => all.split(', ')));
    const places: Program['at'] = {};
    for (const name of names) {
      const bare = name.replace(/\[\d+\]$/, '');
      const place = gl.getUniformLocation(program, bare);
      if (place) places[bare] = own(place);
    }
    return { made: own(program), at: places };
  };

  const buffers: Made[] = [];
  const fill = (kind: number, data: Float32Array | Uint16Array) => {
    const buffer = gl.createBuffer();
    buffers.push(own(buffer));
    gl.bindBuffer(kind, buffer);
    gl.bufferData(kind, data, gl.STATIC_DRAW);
  };
  const each = gl.createBuffer();

  const shape = (cut: Cut): Shape => {
    const { points, index } = shapeOf(cuts[cut].ring, cuts[cut].edge);
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    fill(gl.ARRAY_BUFFER, points);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    fill(gl.ELEMENT_ARRAY_BUFFER, index);
    gl.bindBuffer(gl.ARRAY_BUFFER, each);
    let from = 0;
    for (const [place, count] of attributes) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, count, gl.FLOAT, false, STRIDE, from * 4);
      gl.vertexAttribDivisor(place, 1);
      from += count;
    }
    return { made: own(array), count: index.length };
  };
  const shapes = { plate: shape('plate'), slab: shape('slab'), light: shape('light'), moving: shape('moving'), block: shape('block') };

  const sheet = gl.createVertexArray();
  gl.bindVertexArray(sheet);
  fill(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const target = (sharp: number, deep: boolean): Target => {
    const [width, height] = [screen.width, screen.height].map((v) => Math.max(1, Math.round(v * sharp)));
    const [texture, frame] = [gl.createTexture(), gl.createFramebuffer()];
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    let depth = null;
    if (deep) {
      depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    }
    return { frame: own(frame), texture: own(texture), depth: depth && own(depth), width, height };
  };
  const stage: Stage = {
    screen,
    pixels: { width: gl.drawingBufferWidth, height: gl.drawingBufferHeight },
    piece: build(pieceVertex, pieceFragment),
    light: build(pieceVertex, lightFragment),
    wall: build(sheetVertex, wallFragment),
    soften: build(sheetVertex, softenFragment),
    shapes,
    sheet: own(sheet),
    each: own(each),
    buffers,
    near: [target(NEAR, true), target(NEAR, false)],
    wide: [target(WIDE, false), target(WIDE, false)],
  };
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);

  // What stays as it is from one frame to the next.
  gl.disable(gl.DITHER);
  gl.disable(gl.STENCIL_TEST);
  gl.disable(gl.BLEND);
  gl.depthFunc(gl.LESS);
  gl.cullFace(gl.BACK);
  gl.clearColor(0, 0, 0, 1);
  const held = (program: Program, set: (at: Record<string, WebGLUniformLocation>) => void) => {
    gl.useProgram(program.made as WebGLProgram);
    const places = program.at as Record<string, WebGLUniformLocation>;
    gl.uniform2f(places.screen, screen.width, screen.height);
    if (places.near) gl.uniform1i(places.near, 0);
    if (places.wide) gl.uniform1i(places.wide, 1);
    set(places);
  };
  held(stage.piece, (places) => gl.uniform1f(places.drawn, screen.width / 402));
  held(stage.light, (places) => gl.uniform1f(places.mirror, 0));
  held(stage.wall, (places) => gl.uniform1f(places.drawn, screen.width / 402));
  held(stage.soften, (places) => gl.uniform1i(places.from, 0));
  return stage;
}

const RAD = Math.PI / 180;

/** How they're all turned, as the shaders take it. */
const leanOf = (now: Float32Array): number[] => {
  'worklet';
  const [a, b, c] = [now[at.lean] * RAD, now[at.lean + 1] * RAD, now[at.lean + 2] * RAD];
  const [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
  return [
    cb * cc,
    ca * sc + sa * sb * cc,
    sa * sc - ca * sb * cc,
    -cb * sc,
    ca * cc - sa * sb * sc,
    sa * cc + ca * sb * sc,
    sb,
    -sa * cb,
    ca * cb,
  ];
};

/**
 * Draws the pieces where they are, once, over the wall behind them. `sharp` is how much of what's drawn on it fills, from
 * its lower left corner, and `seed` stirs the wall's grain.
 */
export function draw(gl: Gl, stage: Stage, now: Float32Array, cut: Cut, sharp: number, seed: number) {
  'worklet';
  const { screen, near, wide, soften, wall, piece, light } = stage;
  const [width, height] = [Math.round(stage.pixels.width * sharp), Math.round(stage.pixels.height * sharp)];
  const shape = stage.shapes[cut];
  const lean = leanOf(now);
  const [shine, fade] = [now[at.shine], now[at.fade]];
  const pieces = now.subarray(0, SCENE);

  let glows = 0;
  for (let i = 0; i < COUNT; i++) glows = Math.max(glows, now[i * SIZE + SIZE - 1]);
  const glow = fade > 0.001 && glows > 0.002 ? now[at.glow] * fade : 0;

  gl.bindBuffer(GL.ARRAY_BUFFER, stage.each);
  gl.bufferData(GL.ARRAY_BUFFER, pieces, GL.DYNAMIC_DRAW);

  /** What both programs that draw them are told. */
  const place = (program: Program) => {
    gl.useProgram(program.made);
    gl.uniformMatrix3fv(program.at.lean, false, lean);
    gl.uniform3f(program.at.pivot, now[at.pivot] - screen.width / 2, screen.height / 2 - now[at.pivot + 1], now[at.pivot + 2]);
    gl.uniform1f(program.at.fade, fade);
  };

  // Their lines alone, and that blurred: a little for what's close round them, and more for what's further.
  if (glow > 0) {
    const [a, b] = near;
    const [c, d] = wide;
    gl.bindFramebuffer(GL.FRAMEBUFFER, a.frame);
    gl.viewport(0, 0, a.width, a.height);
    gl.clear(GL.COLOR_BUFFER_BIT | GL.DEPTH_BUFFER_BIT);
    gl.enable(GL.DEPTH_TEST);
    gl.enable(GL.CULL_FACE);
    place(light);
    gl.bindVertexArray(stage.shapes.light.made);
    gl.drawElementsInstanced(GL.TRIANGLES, stage.shapes.light.count, GL.UNSIGNED_SHORT, 0, COUNT);
    gl.disable(GL.CULL_FACE);
    gl.disable(GL.DEPTH_TEST);
    gl.useProgram(soften.made);
    gl.bindVertexArray(stage.sheet);
    gl.activeTexture(GL.TEXTURE0);
    const blur = (from: Target, to: Target, x: number, y: number) => {
      gl.bindFramebuffer(GL.FRAMEBUFFER, to.frame);
      gl.viewport(0, 0, to.width, to.height);
      gl.bindTexture(GL.TEXTURE_2D, from.texture);
      gl.uniform2f(soften.at.by, x / from.width, y / from.height);
      gl.drawArrays(GL.TRIANGLES, 0, 3);
    };
    blur(a, b, 1, 0);
    blur(b, a, 0, 1);
    blur(a, c, 1.4, 0);
    blur(c, d, 1.6, 0);
    blur(d, c, 0, 1.6);
    blur(c, d, 2.6, 0);
    blur(d, c, 0, 2.6);
  }

  gl.bindFramebuffer(GL.FRAMEBUFFER, null);
  gl.viewport(0, 0, width, height);
  gl.clear(GL.COLOR_BUFFER_BIT | GL.DEPTH_BUFFER_BIT);
  gl.enable(GL.DEPTH_TEST);
  gl.activeTexture(GL.TEXTURE1);
  gl.bindTexture(GL.TEXTURE_2D, wide[0].texture);
  gl.activeTexture(GL.TEXTURE0);
  gl.bindTexture(GL.TEXTURE_2D, near[0].texture);

  const halo = now[at.halo] * fade;
  const [halos, slabs, slants]: number[][] = [[], [], []];
  for (let n = 0; n < 4; n++) {
    // The logo's light: each stroke's, wherever that has got to.
    const from = n * (MOVERS / 4) * SIZE;
    const white = n % 2 === 0;
    const own = at.strokes + (n === 3 ? 3 : 0);
    for (let j = 0; j < 3; j++) halos.push(white ? [1, 0.93, 0.92][j] * halo * 0.62 : now[own + j] * halo * 0.95);
    slabs.push(now[from], now[from + 1], now[from + 3] / 2, now[from + 4] / 2);
    slants.push(now[from + 8]);
  }
  /** What there is behind them, which shows through their outlines too. */
  const behind = (program: Program) => {
    gl.uniform2f(program.at.pixels, width, height);
    gl.uniform3f(program.at.page, now[at.page], now[at.page + 1], now[at.page + 2]);
    gl.uniform3f(program.at.pool, now[at.pool], now[at.pool + 1], now[at.pool + 2]);
    gl.uniform4f(program.at.poolAt, now[at.poolAt], now[at.poolAt + 1], now[at.poolAt + 2], now[at.poolAt + 3]);
    gl.uniform3fv(program.at.halo, halos);
    gl.uniform4fv(program.at.slab, slabs);
    gl.uniform1fv(program.at.slant, slants);
    gl.uniform1f(program.at.halos, halo);
    gl.uniform1f(program.at.shine, shine);
    gl.uniform1f(program.at.ground, now[at.floor]);
    gl.uniform1f(program.at.glow, glow);
    gl.uniform1f(program.at.seed, seed);
  };

  // Them first, then in the floor, and the wall last. All are solid, so each part of the screen is worked out once: none
  // of them where another is, and the wall only where they aren't.
  if (fade > 0.001) {
    gl.enable(GL.CULL_FACE);
    place(piece);
    behind(piece);
    gl.uniform3f(piece.at.lamp, now[at.lamp], now[at.lamp + 1], now[at.lamp + 2]);
    gl.uniform1f(piece.at.key, now[at.key]);
    gl.uniform1f(piece.at.mirror, 0);
    gl.bindVertexArray(shape.made);
    gl.drawElementsInstanced(GL.TRIANGLES, shape.count, GL.UNSIGNED_SHORT, 0, COUNT);
    if (shine > 0.01) {
      // No further down than it shows them.
      const top = Math.min(height, Math.round((1 - now[at.floor] / screen.height) * height));
      const foot = Math.max(0, Math.round((1 - (now[at.floor] + 150) / screen.height) * height));
      gl.enable(GL.SCISSOR_TEST);
      gl.scissor(0, foot, width, Math.max(0, top - foot));
      gl.cullFace(GL.FRONT);
      gl.uniform1f(piece.at.mirror, 1);
      gl.drawElementsInstanced(GL.TRIANGLES, shape.count, GL.UNSIGNED_SHORT, 0, COUNT);
      gl.cullFace(GL.BACK);
      gl.disable(GL.SCISSOR_TEST);
    }
    gl.disable(GL.CULL_FACE);
  }
  gl.depthFunc(GL.LEQUAL);
  gl.useProgram(wall.made);
  behind(wall);
  gl.bindVertexArray(stage.sheet);
  gl.drawArrays(GL.TRIANGLES, 0, 3);
  gl.depthFunc(GL.LESS);
}

/** Lets go of all of it. */
export function strike(gl: Gl, stage: Stage) {
  'worklet';
  for (const { frame, texture, depth } of [...stage.near, ...stage.wide]) {
    gl.deleteFramebuffer(frame);
    gl.deleteTexture(texture);
    if (depth) gl.deleteRenderbuffer(depth);
  }
  for (const { made } of Object.values(stage.shapes)) gl.deleteVertexArray(made);
  gl.deleteVertexArray(stage.sheet);
  for (const made of [stage.each, ...stage.buffers]) gl.deleteBuffer(made);
  for (const { made } of [stage.piece, stage.light, stage.wall, stage.soften]) gl.deleteProgram(made);
}
