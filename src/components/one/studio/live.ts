import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { Vector3 } from 'three';

import type { Unit } from '@/db/types';
import { freeNow, hasChip, isThere, nextFrame } from '@/lib/gl';
import { isInFront } from '@/lib/in-front';
import { phase } from '@/lib/motion/clips';
import { bandShift, directionOf } from '@/lib/motion/framing';
import { BONE_COUNT } from '@/lib/motion/solver';
import type { Slide } from '@/lib/one/iron';
import { BAND, createPace, FOV, LEVELS, liveReach, orbitsOf, toZ } from '@/lib/one/live';

import { createBench } from './bench';
import {
  across,
  boneRows,
  DAY,
  finishesOf,
  gather,
  linear,
  NIGHT,
  placeRows,
  readBody,
  sees,
  TINTS,
  tintsOf,
  WATT,
  type Ink,
} from './kit';
import { LAMPS, liveBody, liveThings, smoothFragment, TILES } from './live-shaders';
import { bodyVertex, LAMP, PLACES, shapeFragment, thingVertex, wholeVertex } from './shaders';
import { FRONT_LEFT, type Light, type Shoot } from './shoot';

/** For a camera at the front left. They go round with it, as it's the lifter that turns. */
const WARM = '#FFF1F3';
const RIG: Record<'night' | 'day', Light[]> = {
  night: [
    { power: 17, at: [-0.1, -0.1, 3.2], size: [0.5, 0.4], aim: [0, 0, 0.9], spread: 44 },
    { power: 13, at: [-1.4, -2.6, 1.9], size: [0.6, 0.5], aim: [0, 0, 0.95], spread: 38 },
    { power: 36, at: [-1.7, 1.0, 1.5], size: [0.2, 1.5], aim: [0, 0, 1.05], spread: 60, colour: WARM },
    { power: 32, at: [1.7, 0.8, 1.5], size: [0.2, 1.5], aim: [0, 0, 1.05], spread: 60, colour: WARM },
  ],
  day: [
    { power: 30, at: [0, -0.4, 3.4], size: [3, 3], aim: [0.2, 0, 0.6], spread: 170 },
    { power: 10, at: [-1.6, -2.2, 2.0], size: [1.6, 1.6], aim: [0.2, 0, 0.9], spread: 140 },
  ],
};
/** How bright the picture is, with fewer passes than a photograph has. */
const EXPOSURE = { night: 1.12, day: 1 };

const ANDROID = process.env.EXPO_OS === 'android';
/** A lamp's shadows are this many pixels each way, and reach this far round the lifter's middle, in metres. */
const TILE = ANDROID ? 768 : 1024;
const REACH = 1.5;
/** Without a graphics chip it's drawn this large. */
const ROUGH = 0.3;

/** How much of the way the camera goes to another view, and how quickly a flick dies away, per second. */
const GLIDE = 6;
const FRICTION = 3.2;
const TURN = Math.PI * 2;

export type LiveLook = { dark: boolean; tint: { red: number[]; green: number[]; blue: number[] } };
/** The picture's height in points, and the rows of it, from its foot up, where it goes into the page: from none to all, and back. */
export type LiveView = { height: number; fade: readonly [number, number, number, number] };

/** What this phone manages, once that's known: an index into `LEVELS`, and past them all it doesn't play. */
let level = 0;

/**
 * One rep on our lifter, looping, lit as the photographs are: the same shoot in a single pass, its lamps' softness worked
 * out at each point. It's drawn only while something moves.
 */
export function createLive(gl: ExpoWebGLRenderingContext, model: ArrayBuffer, ink: Ink, shoot: Shoot, view: LiveView) {
  const { clip } = shoot;
  const [width, height] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  const chip = hasChip(gl);
  const bench = createBench(gl);
  const {
    COLOR_ATTACHMENT0,
    COLOR_BUFFER_BIT,
    DEPTH_ATTACHMENT,
    DEPTH_BUFFER_BIT,
    DEPTH_COMPONENT24,
    DEPTH_TEST,
    FRAMEBUFFER,
    LEQUAL,
    LINEAR,
    POLYGON_OFFSET_FILL,
    RENDERBUFFER,
    RGBA,
    RGBA8,
    TEXTURE0,
    TEXTURE_2D,
    TRIANGLES,
    UNSIGNED_BYTE,
    UNSIGNED_INT,
    UNSIGNED_SHORT,
  } = bench.GL;
  const UNIT = { shade: 0, ink: 1, film: 2 };

  const shared = ['view', 'room', 'lamps', 'shade', 'taps', 'red', 'green', 'blue'];
  const programs = {
    body: bench.program(bodyVertex(BONE_COUNT, TINTS, false), liveBody),
    things: bench.program(thingVertex(false), liveThings),
    bodyShape: bench.program(bodyVertex(BONE_COUNT, TINTS, true), shapeFragment),
    thingShape: bench.program(thingVertex(true), shapeFragment),
    smooth: bench.program(wholeVertex, smoothFragment),
  };
  const asks: Record<keyof typeof programs, string[]> = {
    body: [...shared, 'bones', 'tints', 'clay'],
    things: [...shared, 'places', 'finishes', 'ink'],
    bodyShape: ['view', 'bones'],
    thingShape: ['view', 'places'],
    smooth: ['film'],
  };

  const body = readBody(model);
  const bodyArray = bench.lifter(body);
  const things = bench.things();
  const shade = bench.shades(UNIT.shade, TILES * TILE, TILES * TILE);
  bench.texture(UNIT.ink, LINEAR);
  gl.texImage2D(TEXTURE_2D, 0, RGBA8, ink.width, ink.height, 0, RGBA, UNSIGNED_BYTE, ink.pixels);

  /** What it's drawn on first where its edges are smoothed here. iOS does that itself. */
  const film =
    ANDROID || !chip
      ? {
          sheet: bench.sheet(),
          frame: bench.framebuffer(),
          map: bench.texture(UNIT.film, LINEAR),
          depth: bench.depthbuffer(),
        }
      : null;
  let size = { width, height };
  function sizeFilm(fine: number) {
    if (!film) return;
    size = { width: Math.round(width * fine), height: Math.round(height * fine) };
    gl.activeTexture(TEXTURE0 + UNIT.film);
    gl.bindTexture(TEXTURE_2D, film.map);
    gl.texImage2D(TEXTURE_2D, 0, RGBA8, size.width, size.height, 0, RGBA, UNSIGNED_BYTE, null);
    gl.bindRenderbuffer(RENDERBUFFER, film.depth);
    gl.renderbufferStorage(RENDERBUFFER, DEPTH_COMPONENT24, size.width, size.height);
    gl.bindFramebuffer(FRAMEBUFFER, film.frame);
    gl.framebufferTexture2D(FRAMEBUFFER, COLOR_ATTACHMENT0, TEXTURE_2D, film.map, 0);
    gl.framebufferRenderbuffer(FRAMEBUFFER, DEPTH_ATTACHMENT, RENDERBUFFER, film.depth);
  }

  gl.enable(DEPTH_TEST);
  gl.depthFunc(LEQUAL);
  gl.polygonOffset(2, 4);
  gl.clearColor(0, 0, 0, 0);

  // ---- What's sent of the shoot.

  let all = gather([], ink);
  /** Nothing's drawn before what's with the lifter has been sent: the buffers it would be drawn from are empty till then. */
  let loaded = false;
  const bones = new Float32Array(BONE_COUNT * 12);
  const places = new Float32Array(PLACES * 12);
  const seen = new Float32Array(16);
  const room = new Float32Array(16);
  const lamps = new Float32Array(LAMPS * LAMP * 4);
  let look: LiveLook = { dark: true, tint: { red: [1, 0, 0], green: [0, 1, 0], blue: [0, 0, 1] } };
  let dressed: boolean | null = null;

  function send(name: keyof typeof programs, uniform: string, values: Float32Array) {
    gl.uniform4fv(programs[name].at[uniform], values);
  }
  function dress() {
    if (dressed === look.dark) return;
    dressed = look.dark;
    const by = look.dark ? NIGHT : DAY;
    gl.useProgram(programs.body.made);
    send('body', 'tints', tintsOf(by, shoot.glow));
    send('body', 'clay', Float32Array.from(by.skin));
    gl.useProgram(programs.things.made);
    send('things', 'finishes', finishesOf(by));
  }
  function pose(p: number) {
    shoot.pose(p);
    boneRows(shoot, body, bones);
    placeRows(all.places, places);
    for (const [name, uniform, values] of [
      ['body', 'bones', bones],
      ['bodyShape', 'bones', bones],
      ['things', 'places', places],
      ['thingShape', 'places', places],
    ] as const) {
      gl.useProgram(programs[name].made);
      send(name, uniform, values);
    }
  }

  // ---- The camera: a view is a turn and a height, from as near as all the lifter reaches allows.

  const aspect = width / height;
  const orbits = orbitsOf(clip, liveReach(clip, shoot.poser, shoot.place), aspect);
  let { yaw, framing } = orbits.get(clip.views[0].id)!;
  /** Where it's going, and where it is on its way there: its turn and its height, what it looks at, and from how far. */
  const goal = { target: new Vector3(), distance: 0 };
  const at = { yaw, pitch: framing.pitch, target: new Vector3(), distance: 0 };
  const [eye, aim, way] = Array.from({ length: 3 }, () => new Vector3());
  let gliding = false;
  /** Goes `near` of the way there; all of it is 1. */
  function stand(near = 1) {
    // The short way round.
    const gap = ((((yaw - at.yaw + Math.PI) % TURN) + TURN) % TURN) - Math.PI;
    at.yaw = near === 1 ? yaw : at.yaw + gap * near;
    at.pitch += (framing.pitch - at.pitch) * near;
    framing.at(at.yaw, goal);
    at.target.lerp(goal.target, near);
    at.distance += (goal.distance - at.distance) * near;
    toZ(at.target, aim);
    toZ(way.copy(at.target).addScaledVector(directionOf(at.yaw, at.pitch, eye), at.distance), eye);
    const left =
      Math.abs(gap) +
      Math.abs(framing.pitch - at.pitch) +
      Math.abs(goal.distance - at.distance) +
      at.target.distanceTo(goal.target);
    gliding = near < 1 && left > 0.003;
  }
  stand();
  /** Turned by hand, it's there at once. Its height may still be on its way. */
  function turn(radians: number) {
    yaw = at.yaw += radians;
    if (!gliding) stand();
  }

  const [ahead, side, top, point, to, right, up] = Array.from({ length: 7 }, () => new Vector3());
  const rigs = { night: RIG.night.map(shone), day: RIG.day.map(shone) };
  /** A lamp's own numbers: how wide it spreads, its light, and how far its shadows blur, as if what casts them were this far off. */
  function shone(l: Light) {
    const half = (l.spread * Math.PI) / 360;
    return {
      ...l,
      tan: Math.tan(half),
      narrow: 1 / (Math.tan(half) - half),
      light: linear(l.colour ?? '#FFFFFF').map((c) => c * l.power * WATT),
      soft: Math.max(Math.min(...l.size), 0.3) * 0.11,
      tall: l.size[1] > 1 && l.size[0] < 0.5 ? 0.62 : 0,
    };
  }
  /** Puts the lamps round the lifter for where the camera is, and says how many there are. */
  function light(): number {
    const turn = Math.atan2(eye.y - aim.y, eye.x - aim.x) - FRONT_LEFT;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const rig = rigs[look.dark ? 'night' : 'day'];
    rig.forEach((l, i) => {
      const [a, b, c] = l.at;
      point.set(a * cos - b * sin + aim.x, a * sin + b * cos + aim.y, c);
      const [x, y] = l.aim;
      ahead.set(x * cos - y * sin + aim.x, x * sin + y * cos + aim.y, Math.max(0.35, Math.min(1.2, aim.z)));
      ahead.sub(point).normalize();
      to.subVectors(shoot.middle, point);
      const distance = to.length();
      to.divideScalar(distance);
      const f = 1 / Math.tan(Math.asin(Math.min(0.95, REACH / distance)));
      const k = i * LAMP * 4;
      lamps.set(
        [
          point.x,
          point.y,
          point.z,
          1,
          ahead.x,
          ahead.y,
          ahead.z,
          l.tan,
          ...l.light,
          l.narrow,
          i % TILES,
          Math.floor(i / TILES),
          (l.soft * f) / distance,
          l.tall,
        ],
        k,
      );
      across(to, side, top);
      sees(lamps, k + 16, point, side, top, to, [f, f, 0, 0], Math.max(0.15, distance - 2), distance + 2.4);
    });
    return rig.length;
  }

  function render() {
    const count = light();
    gl.bindFramebuffer(FRAMEBUFFER, shade);
    gl.clear(DEPTH_BUFFER_BIT);
    gl.enable(POLYGON_OFFSET_FILL);
    for (const name of ['bodyShape', 'thingShape'] as const) {
      gl.useProgram(programs[name].made);
      gl.bindVertexArray(name === 'bodyShape' ? bodyArray : things.array);
      for (let i = 0; i < count; i++) {
        gl.viewport((i % TILES) * TILE, Math.floor(i / TILES) * TILE, TILE, TILE);
        send(name, 'view', lamps.slice((i * LAMP + 4) * 4, (i * LAMP + 8) * 4));
        if (name === 'bodyShape') gl.drawElements(TRIANGLES, body.count, UNSIGNED_SHORT, 0);
        else if (all.points.casting > 0) gl.drawElements(TRIANGLES, all.points.casting, UNSIGNED_INT, 0);
      }
    }
    gl.disable(POLYGON_OFFSET_FILL);

    ahead.subVectors(aim, eye).normalize();
    across(ahead, right, up);
    const f = 1 / Math.tan((FOV * Math.PI) / 360);
    // Up by as much as puts the middle of what's kept clear in the middle of the picture.
    sees(seen, 0, eye, right, up, ahead, [f / aspect, f, 0, 2 * bandShift(BAND)], 0.05, 16);
    const { floor } = shoot;
    const by = look.dark ? NIGHT : DAY;
    const fade = view.fade.map((row) => (row * size.height) / view.height);
    room.set([
      eye.x,
      eye.y,
      eye.z,
      count,
      ...by.sky,
      look.dark ? 0 : 1,
      floor.x,
      floor.y,
      floor.r,
      EXPOSURE[look.dark ? 'night' : 'day'],
      ...fade,
    ]);
    gl.bindFramebuffer(FRAMEBUFFER, film ? film.frame : null);
    gl.viewport(0, 0, size.width, size.height);
    gl.clear(COLOR_BUFFER_BIT | DEPTH_BUFFER_BIT);
    const { taps } = LEVELS[Math.min(level, LEVELS.length - 1)];
    // Nothing's seen through anything here, so what's drawn is just put down: the lifter first, as they hide the most.
    for (const name of ['body', 'things'] as const) {
      const { made, at } = programs[name];
      gl.useProgram(made);
      send(name, 'view', seen);
      send(name, 'room', room);
      send(name, 'lamps', lamps);
      gl.uniform1i(at.taps, taps);
      for (const row of ['red', 'green', 'blue'] as const) gl.uniform3fv(at[row], look.tint[row]);
      gl.bindVertexArray(name === 'body' ? bodyArray : things.array);
      if (name === 'body') gl.drawElements(TRIANGLES, body.count, UNSIGNED_SHORT, 0);
      else if (all.points.all > 0) gl.drawElements(TRIANGLES, all.points.all, UNSIGNED_INT, 0);
    }
    if (film) {
      gl.bindFramebuffer(FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.disable(DEPTH_TEST);
      gl.useProgram(programs.smooth.made);
      gl.bindVertexArray(film.sheet);
      gl.drawArrays(TRIANGLES, 0, 3);
      gl.enable(DEPTH_TEST);
    }
    gl.endFrameEXP();
  }

  // ---- The rep.

  let playing = false;
  let speed = 1;
  let time = 0;
  let last = 0;
  let still: number | null = null;
  let spin = 0;
  let dragging = false;
  let scheduled = false;
  let gone = false;
  let listener: ((seconds: number) => void) | null = null;
  let onSlow: (() => void) | null = null;
  let waiting: (() => void)[] = [];
  const pace = createPace();

  function frame() {
    scheduled = false;
    // The view has it drawn again once the app is back in front.
    if (gone || !isInFront()) return;
    const { fps } = LEVELS[Math.min(level, LEVELS.length - 1)];
    // Leaves out the frames a faster screen has between.
    if (performance.now() - last < 1000 / fps - 4) return draw();
    // Waits for the one before to be drawn: on a slow phone they'd queue up otherwise, and it would trail the finger.
    if (!isThere(gl)) return;
    const now = performance.now();
    const gap = now - last;
    const seconds = Math.min(Math.max(gap, 0) / 1000, 0.1);
    last = now;
    let moving = false;
    if (playing && still === null) {
      time += seconds * speed;
      moving = true;
    }
    if (!dragging && Math.abs(spin) > 0.02) {
      turn(spin * seconds);
      spin *= Math.exp(-FRICTION * seconds);
      moving = true;
    }
    if (gliding) {
      stand(1 - Math.exp(-GLIDE * seconds));
      moving = true;
    }
    if (chip && moving && level < LEVELS.length && pace.late(gap, fps)) {
      level += 1;
      if (level < LEVELS.length) sizeFilm(LEVELS[level].fine);
      else onSlow?.();
    }
    dress();
    pose(still ?? phase(clip, time).p);
    render();
    if (still === null) listener?.(time);
    if (waiting.length > 0) {
      const told = waiting;
      waiting = [];
      // `isThere` waits for all that's been asked for. The first picture takes longest, as what it's drawn with is made then.
      nextFrame(gl, () => {
        if (isThere(gl)) told.forEach((tell) => tell());
      });
    }
    if (moving) draw();
  }
  function draw() {
    if (scheduled || gone || !loaded) return;
    scheduled = true;
    nextFrame(gl, frame);
  }
  /** Starts to move after standing still: the time in between doesn't count. */
  function go() {
    if (!scheduled) {
      last = performance.now() - 17;
      pace.reset();
    }
    draw();
  }

  return {
    /** Whether its shaders are made; it waits for them, so give them a moment. Null, or why this phone can't. */
    ready(): string | null {
      const problem = bench.ready(programs, asks);
      if (problem) return problem;
      for (const [name, uniform, unit] of [
        ['body', 'shade', UNIT.shade],
        ['things', 'shade', UNIT.shade],
        ['things', 'ink', UNIT.ink],
        ['smooth', 'film', UNIT.film],
      ] as const) {
        gl.useProgram(programs[name].made);
        gl.uniform1i(programs[name].at[uniform], unit);
      }
      sizeFilm(chip ? LEVELS[Math.min(level, LEVELS.length - 1)].fine : ROUGH);
      return null;
    },
    /** Whether this phone is quick enough to play it. If not, `hold` shows the rep's ends. */
    plays: () => chip && level < LEVELS.length,
    setLook(next: LiveLook) {
      look = next;
      go();
    },
    /** What's on the bar, and all that's there with it. */
    load(slides: Slide[], unit: Unit) {
      if (shoot.barbell) shoot.load(slides, unit);
      all = gather(shoot.things, ink);
      things.send(all);
      loaded = true;
      go();
    },
    play(on: boolean) {
      playing = on;
      go();
    },
    setSpeed(value: number) {
      speed = value;
    },
    setView(id: string, atOnce = false) {
      const next = orbits.get(id);
      if (!next) return;
      spin = 0;
      ({ yaw, framing } = next);
      gliding = !atOnce;
      if (atOnce) stand();
      go();
    },
    drag(radians: number) {
      dragging = true;
      spin = 0;
      turn(-radians);
      go();
    },
    release(radiansPerSecond: number) {
      dragging = false;
      spin = -radiansPerSecond;
      go();
    },
    /** Holds the rep this far through it, or with null lets it go on. */
    hold(at: number | null) {
      still = at;
      go();
    },
    /** Told how far into its reps it is, in seconds, each time it's drawn; and if this phone turns out too slow to play it. */
    listen(to: ((seconds: number) => void) | null, slow: (() => void) | null) {
      listener = to;
      onSlow = slow;
    },
    draw: go,
    /** Once it's drawn as it is now. Never, if it's gone by then. */
    drawn: () =>
      new Promise<void>((resolve) => {
        waiting.push(resolve);
        go();
      }),
    dispose() {
      gone = true;
      listener = onSlow = null;
      waiting = [];
      bench.dispose();
      freeNow(gl);
    },
  };
}

export type Live = ReturnType<typeof createLive>;
