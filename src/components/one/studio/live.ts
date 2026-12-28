import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { Matrix4, Vector3 } from 'three';

import type { Unit } from '@/db/types';
import { freeNow, hasChip, isThere, nextFrame } from '@/lib/gl';
import { isInFront } from '@/lib/in-front';
import { createBetween } from '@/lib/motion/between';
import { phase, type Vec3 } from '@/lib/motion/clips';
import { bandShift, directionOf, type Band } from '@/lib/motion/framing';
import { BONE_COUNT, rigBones } from '@/lib/motion/solver';
import { slideTime, type Slide } from '@/lib/one/iron';
import { BAND, createPace, FOV, LEVELS, liveReach, orbitFrom, orbitsOf, toZ } from '@/lib/one/live';

import { createBench } from './bench';
import {
  across,
  boneRows,
  DAY,
  finishesOf,
  gather,
  linear,
  NIGHT,
  packed,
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
import { FRONT_LEFT, STORED, type Light, type Shoot, type Thing } from './shoot';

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
/** Someone hanging from a bar has their hands above the lamps' light: it's this much higher for them, in metres, and wider. */
const HANGS = { up: 0.25, wide: 1.1 };
const hangs = (s: Shoot) => (s.clip.barProp === 'pullupBar' ? 1 : 0);
/** Without a graphics chip it's drawn this large. */
const ROUGH = 0.3;

/** How much of the way the camera goes to another view, and how quickly a flick dies away, per second. */
const GLIDE = 6;
const FRICTION = 3.2;
const TURN = Math.PI * 2;

/**
 * How long a lifter takes from one lift into another, in ms, and the shares of that by when what they held is gone, from
 * when what they'll hold comes and until when, and from when their rep is on its way.
 */
const MOVE = 620;
const GONE = 0.26;
const COMES = 0.42;
const HELD = 0.86;
const BEGINS = 0.7;
/** How much further off the camera is halfway; and their head, which it keeps in the picture on the way, and that's this large. */
const BACK = 0.12;
const HEAD = { bone: rigBones.findIndex((bone) => bone.name === 'head'), radius: 0.09 };
const smooth = (t: number) => t * t * (3 - 2 * t);
/** How quickly what's in their hands grows, per second. */
const GROWS = 11;

export type LiveLook = { dark: boolean; tint: { red: number[]; green: number[]; blue: number[] } };
/**
 * The picture's height in points, and the rows of it, from its foot up, where it goes into the page: from none to all, and
 * back; and how much of it is kept clear round the lifter.
 */
export type LiveView = { height: number; fade: readonly [number, number, number, number]; band?: Band };
/** Where a lift is seen from, other than its clip's own views: from the lifter towards the camera; `upper` leaves out their legs. */
export type Seen = { from: Vec3; upper?: boolean };

/** What this phone manages, once that's known: an index into `LEVELS`, and past them all it doesn't play. */
let level = 0;

/**
 * One rep on our lifter, looping, lit as the photographs are: the same shoot in a single pass, its lamps' softness worked
 * out at each point. It's drawn only while something moves.
 */
export function createLive(
  gl: ExpoWebGLRenderingContext,
  model: ArrayBuffer,
  ink: Ink,
  first: Shoot,
  view: LiveView,
  seen?: Seen,
) {
  let shoot = first;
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
  /** Which place each of those things is at, but for the floor. What's printed on a plate shares its place. */
  let placed: { thing: Thing; at: number }[] = [];
  /** What they'll hold, put together before they set off for it: that takes longer than a frame. */
  let coming: typeof all | null = null;
  /** Nothing's drawn before what's with the lifter has been sent: the buffers it would be drawn from are empty till then. */
  let loaded = false;
  function put() {
    all = coming ?? gather(shoot.things, ink);
    coming = null;
    placed = all.places.flatMap((place, at) => {
      const thing = shoot.things.find((one) => one.place === place)!;
      return thing.finish === 'floor' ? [] : [{ thing, at }];
    });
    heft = grown;
    things.send(all);
    loaded = true;
  }
  const bones = new Float32Array(BONE_COUNT * 12);
  const places = new Float32Array(PLACES * 12);
  const sight = new Float32Array(16);
  const room = new Float32Array(16);
  const lamps = new Float32Array(LAMPS * LAMP * 4);
  let look: LiveLook = { dark: true, tint: { red: [1, 0, 0], green: [0, 1, 0], blue: [0, 0, 1] } };
  /** What the lifter's muscles were last coloured for: which light, which lift, and whether they were there by then. */
  let dressed: { dark: boolean; shoot: Shoot; there: boolean } | null = null;

  /** How far they are from the lift before into this one, and whether what they held then is still there. */
  let turned = 1;
  let holding = false;
  let onHeld: (() => void) | null = null;
  const between = createBetween();
  const [frames, moved] = [0, 1].map(() => Array.from({ length: BONE_COUNT }, () => new Matrix4()));
  /** The muscles' colours: the lift before's, this one's, and as they are. */
  const [was, now, tints] = [0, 1, 2].map(() => new Float32Array(TINTS * 4));
  const [floorWas, floor] = [{ ...shoot.floor }, { ...shoot.floor }];
  /** How far they're hanging, from 0 to 1: from one lift into another the lamps go up or down with them. */
  let [hungWas, hung] = [hangs(shoot), hangs(shoot)];
  /** The plates' move, in ms, and how long that takes; and how large what's in the hands is, and is to be. */
  let slid = 0;
  let slides = 0;
  let heft = 1;
  let grown = 1;

  function send(name: keyof typeof programs, uniform: string, values: Float32Array) {
    gl.uniform4fv(programs[name].at[uniform], values);
  }
  function dress() {
    const there = turned === 1;
    const relit = dressed?.dark !== look.dark;
    if (!relit && there && dressed?.there && dressed.shoot === shoot) return;
    const by = look.dark ? NIGHT : DAY;
    if (relit || dressed?.shoot !== shoot) now.set(tintsOf(by, shoot.glow));
    // By another light at once; into another lift as they go.
    if (relit) was.set(now);
    const t = smooth(turned);
    for (let i = 0; i < tints.length; i++) tints[i] = was[i] + (now[i] - was[i]) * t;
    dressed = { dark: look.dark, shoot, there };
    gl.useProgram(programs.body.made);
    send('body', 'tints', tints);
    if (!relit) return;
    send('body', 'clay', Float32Array.from(by.skin));
    gl.useProgram(programs.things.made);
    send('things', 'finishes', finishesOf(by));
  }
  /** Draws one of the things this large, about its own place. */
  function scale(at: number, by: number) {
    if (by === 1) return;
    for (let r = at * 12; r < at * 12 + 12; r += 4) for (let k = 0; k < 3; k++) places[r + k] *= by;
  }
  function pose(p: number) {
    shoot.pose(p, slid);
    const t = smooth(turned);
    if (turned < 1) {
      between.mix(shoot.frames, t, frames);
      frames.forEach((frame, i) => moved[i].multiplyMatrices(frame, STORED[i]));
    }
    boneRows(turned < 1 ? { bones: moved } : shoot, body, bones);
    placeRows(all.places, places);
    const [gone, come] = [turned / GONE, (turned - COMES) / (HELD - COMES)].map((v) => Math.min(1, Math.max(0, v)));
    const here = holding ? 1 - gone * gone : 1 - (1 - come) ** 3;
    for (const { thing, at } of placed) scale(at, here * thing.solid * (thing.held ? heft : 1));
    for (const k of ['x', 'y', 'r'] as const) floor[k] = floorWas[k] + (shoot.floor[k] - floorWas[k]) * t;
    hung = hungWas + (hangs(shoot) - hungWas) * t;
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
  const band = view.band ?? BAND;
  /** Where to see a lift from: its clip's views, by their names, and where it's seen from at first. */
  function around({ clip, poser, place }: Shoot, seen?: Seen) {
    const reach = liveReach(clip, poser, place, { upper: seen?.upper });
    const orbits = orbitsOf(clip, reach, aspect, band);
    return { orbits, start: seen ? orbitFrom(seen.from, reach, aspect, band) : orbits.get(clip.views[0].id)! };
  }
  let { orbits, start } = around(shoot, seen);
  let { yaw, framing } = start;
  /** Where it's going, and where it is on its way there: its turn and its height, what it looks at, and from how far. */
  const goal = { target: new Vector3(), distance: 0 };
  const at = { yaw, pitch: framing.pitch, target: new Vector3(), distance: 0 };
  /** Where it was as the lifter left the lift before. */
  const left = { yaw, pitch: 0, target: new Vector3(), distance: 0 };
  const [eye, aim, way] = Array.from({ length: 3 }, () => new Vector3());
  let gliding = false;
  /** Goes `near` of the way there, all of it being 1, and stands so much further `back`. */
  function stand(near = 1, from = at, back = 0) {
    // The short way round.
    const gap = ((((yaw - from.yaw + Math.PI) % TURN) + TURN) % TURN) - Math.PI;
    at.yaw = near === 1 ? yaw : from.yaw + gap * near;
    at.pitch = from.pitch + (framing.pitch - from.pitch) * near;
    framing.at(at.yaw, goal);
    at.target.lerpVectors(from.target, goal.target, near);
    at.distance = (from.distance + (goal.distance - from.distance) * near) * (1 + back);
    toZ(at.target, aim);
    toZ(way.copy(at.target).addScaledVector(directionOf(at.yaw, at.pitch, eye), at.distance), eye);
    const further =
      Math.abs(gap) +
      Math.abs(framing.pitch - at.pitch) +
      Math.abs(goal.distance - at.distance) +
      at.target.distanceTo(goal.target);
    gliding = near < 1 && further > 0.003;
  }
  stand();
  /** Turned by hand, it's there at once. Its height may still be on its way. */
  function turn(radians: number) {
    left.yaw += radians;
    // It's on its way with the lifter, who goes on from however they're turned.
    if (turned < 1) return void (yaw += radians);
    yaw = at.yaw += radians;
    if (!gliding) stand();
  }

  const [ahead, side, top, point, to, right, up] = Array.from({ length: 7 }, () => new Vector3());
  const rigs = { night: RIG.night.map(shone), day: RIG.day.map(shone) };
  /** A lamp's own numbers: half the angle it spreads, its light, and how far its shadows blur, as if what casts them were this far off. */
  function shone(l: Light) {
    return {
      ...l,
      half: (l.spread * Math.PI) / 360,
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
    const [higher, wider] = [HANGS.up * hung, 1 + (HANGS.wide - 1) * hung];
    rig.forEach((l, i) => {
      const [a, b, c] = l.at;
      point.set(a * cos - b * sin + aim.x, a * sin + b * cos + aim.y, c + higher);
      const [x, y] = l.aim;
      ahead.set(x * cos - y * sin + aim.x, x * sin + y * cos + aim.y, Math.max(0.35, Math.min(1.2, aim.z)) + higher);
      ahead.sub(point).normalize();
      to.subVectors(shoot.middle, point);
      const distance = to.length();
      to.divideScalar(distance);
      const half = l.half * wider;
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
          Math.tan(half),
          ...l.light,
          1 / (Math.tan(half) - half),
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

  /** How far their head is out of what's kept clear: from one lift into another they may be taller than in either. */
  function above(f: number): number {
    if (turned === 1) return 0;
    point
      .set(0, shoot.poser.lengths[HEAD.bone], 0)
      .applyMatrix4(frames[HEAD.bone])
      .addScaledVector(up, HEAD.radius)
      .sub(eye);
    return Math.max(0, (f * point.dot(up)) / point.dot(ahead) + 2 * bandShift(band) - (1 - 2 * band.top));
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
    sees(sight, 0, eye, right, up, ahead, [f / aspect, f, 0, 2 * bandShift(band) - above(f)], 0.05, 16);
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
      send(name, 'view', sight);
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
    if (turned < 1) {
      const before = turned;
      turned = Math.min(1, turned + (seconds * 1000) / MOVE);
      if (holding && turned >= GONE) {
        holding = false;
        put();
      }
      if (before < HELD && turned >= HELD) onHeld?.();
      stand(smooth(turned), left, BACK * Math.sin(Math.PI * turned));
      moving = true;
    }
    if (!holding && heft !== grown) {
      const near = grown - heft;
      heft = Math.abs(near) < 0.003 ? grown : heft + near * (1 - Math.exp(-GROWS * seconds));
      moving = true;
    }
    if (slid < slides) {
      slid = Math.min(slides, slid + seconds * 1000);
      moving = true;
    }
    if (playing && still === null) {
      if (turned >= BEGINS) time += seconds * speed;
      moving = true;
    }
    if (!dragging && Math.abs(spin) > 0.02) {
      turn(spin * seconds);
      spin *= Math.exp(-FRICTION * seconds);
      moving = true;
    }
    if (gliding && turned === 1) {
      stand(1 - Math.exp(-GLIDE * seconds));
      moving = true;
    }
    if (chip && moving && level < LEVELS.length && pace.late(gap, fps)) {
      level += 1;
      if (level < LEVELS.length) sizeFilm(LEVELS[level].fine);
      else onSlow?.();
    }
    dress();
    pose(still ?? phase(shoot.clip, time).p);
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
    /** What's on the bar, some of it maybe on its way there, and all that's there with it. */
    load(plates: Slide[], unit: Unit) {
      if (shoot.barbell) shoot.load(plates, unit);
      slid = 0;
      slides = slideTime(plates);
      // What they'll hold comes once what they held is gone.
      if (holding) coming = gather(shoot.things, ink);
      else put();
      go();
    },
    /** How large what's in their hands is, 1 being its own size. It grows into that, or is it at once. */
    setHeft(value: number, atOnce = false) {
      grown = value;
      if (atOnce) heft = value;
      go();
    },
    /** Has what another lift is done with ready to be drawn, which takes a moment the first time. */
    prepare(next: Shoot) {
      for (const { geometry } of next.things) packed(geometry);
    },
    /**
     * Goes on to another lift. The lifter moves into it, seen from there, as what they held goes and what they'll hold, `heft`
     * large, comes: `held` is told once that's in their hands. Or, `still`, they're there at once.
     */
    change(
      next: Shoot,
      seen: Seen,
      { heft: size = 1, still = false, held }: { heft?: number; still?: boolean; held?: () => void } = {},
    ) {
      // With nothing drawn yet there's nothing to come from.
      const atOnce = still || !loaded;
      between.leave(turned < 1 ? frames : shoot.frames);
      was.set(tints);
      Object.assign(floorWas, atOnce ? next.floor : floor);
      hungWas = atOnce ? hangs(next) : hung;
      shoot = next;
      ({ orbits, start } = around(shoot, seen));
      ({ yaw, framing } = start);
      spin = 0;
      time = 0;
      slid = slides = 0;
      turned = atOnce ? 1 : 0;
      holding = !atOnce;
      grown = size;
      onHeld = held ?? null;
      coming = null;
      Object.assign(left, at, { target: left.target.copy(at.target) });
      if (atOnce) {
        stand();
        put();
      }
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
