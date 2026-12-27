import { CylinderGeometry, Matrix4, PlaneGeometry, RingGeometry, Vector3, type BufferGeometry } from 'three';

import { latheGeometry, propGeometries } from '@/components/body/prop-geometry';
import type { Exercise, Unit } from '@/db/types';
import { exerciseClip } from '@/lib/exercise-clips';
import { poseAt, type Clip, type Vec3 } from '@/lib/motion/clips';
import { bandShift, frameView, type Ball } from '@/lib/motion/framing';
import { createMechanism, movingMatrix } from '@/lib/motion/mechanism';
import type { PropName } from '@/lib/motion/props';
import { BONE_COUNT, createPoser, heldProps, restFrame, rigBones, type Poser } from '@/lib/motion/solver';
import { exerciseMuscles, facingWorked } from '@/lib/muscle-progress';
import { camera as cameraOf, HELD, spot, STAGE, type Spot } from '@/lib/one/camera';
import { endsOf, type Ends } from '@/lib/one/hot-bar';
import iron from '@/lib/one/iron-shapes.json';
import { END, SHOULDER, slideAt, type Slide } from '@/lib/one/iron';
import { BLEED, exerciseGlow, legs, type Glow } from '@/lib/one/scenes';
import { shots } from '@/lib/one/shots';
import { ownBar } from '@/lib/progression';

import rigFile from '../../../../assets/body/rig.json';

/**
 * What an exercise's picture is taken of: the lifter partway into the rep, what they lift and lie on, the lights round
 * them and the camera, all in the clips' own space, metres with Z up. Nothing here draws.
 */
export type Shoot = {
  /** The rep, what moves the body through it, and where in the room that is. */
  clip: Clip;
  poser: Poser;
  place: Matrix4;
  camera: Camera;
  /** The upright sheet the number stands on: `x`, `y` and `z` out of the picture, and how far. What's past it is behind the number. */
  sheet: readonly [number, number, number, number];
  floor: { x: number; y: number; r: number };
  lights: { night: Light[]; day: Light[] };
  /** Where each of the body's bones is in the room, and takes the body from how the model is stored: a `STORED` for each. */
  frames: Matrix4[];
  bones: Matrix4[];
  things: Thing[];
  glow: Glow;
  /** The rows of the stage that anything's on all through the rep, in front of the sheet and behind it. */
  rows: { near: Rows; far: Rows };
  /** What the shadows are drawn round. */
  middle: Vector3;
  /** How far into the rep the lifter is held, and where a rep goes from there and back. */
  rest: number;
  away: number;
  /** The barbell they hold, whose plates are the set's: where it is on the stage at rest, and the area its nearer plates move in. */
  barbell: { ends: Ends; plates: Spot; area: Area } | null;
  /** Puts these plates on the bar, some of them maybe still on their way. */
  load(slides: Slide[], unit: Unit): void;
  /** Puts everything `p` of the way into the rep, and the plates `t` ms into their move. */
  pose(p: number, t?: number): void;
};

/** Part of the stage, from side to side; and any part of it. */
export type Rows = { top: number; foot: number };
export type Area = { x: number; y: number; width: number; height: number };
/** `focus` is the distance that's sharp; `shift` moves the picture by shares of the stage's width and height. */
export type Camera = { eye: Vec3; look: Vec3; fov: number; shift: readonly [number, number]; focus: number; stop: number };
/** A soft box: how strong, where, how large, what it points at, how wide it spreads in degrees, and its colour. */
export type Light = { power: number; at: Vec3; size: readonly [number, number]; aim: Vec3; spread: number; colour?: string };
export type Finish = 'frame' | 'pad' | 'steel' | 'knurl' | 'iron' | 'plate' | 'ink' | 'darkInk' | 'floor';
/** One shape of one finish. `solid` under 1 is a plate still coming or going; `label` is what's printed on it; `held` is a dumbbell's, or the like. */
export type Thing = { geometry: BufferGeometry; finish: Finish; place: Matrix4; solid: number; label?: string; held?: boolean };

/** The model's space, Y up, to the clips'. */
const FROM_MODEL = new Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
/** From how the model is stored to each bone's own space. */
export const STORED = rigBones.map((bone) => restFrame(bone).invert().multiply(FROM_MODEL));
const UP = new Vector3(0, 0, 1);
const FOV = 42;
/** The lifter's middle is this far in front of the number. */
const CLEAR = 0.16;
/** Room round what's on the stage, in its points, and the largest plate's radius, in metres. */
const MARGIN = 6;
const BIGGEST = 0.225;

// ---- The lights, for a camera at the front left; they turn with it.

const WARM = '#FFF1F3';
const NIGHT: Light[] = [
  { power: 17, at: [-0.1, -0.1, 3.2], size: [0.5, 0.4], aim: [0, 0, 0.9], spread: 40 },
  { power: 13, at: [-1.4, -2.6, 1.9], size: [0.6, 0.5], aim: [0, 0, 0.95], spread: 38 },
  { power: 24, at: [-1.7, 1.0, 1.5], size: [0.2, 1.5], aim: [0, 0, 1.05], spread: 60, colour: WARM },
  { power: 20, at: [1.7, 0.8, 1.5], size: [0.2, 1.5], aim: [0, 0, 1.05], spread: 60, colour: WARM },
];
const DAY: Light[] = [
  { power: 30, at: [0, -0.4, 3.4], size: [3, 3], aim: [0.2, 0, 0.6], spread: 170 },
  { power: 10, at: [-1.6, -2.2, 2.0], size: [1.6, 1.6], aim: [0.2, 0, 0.9], spread: 140 },
];
/** Which way round the lifter a camera at the front left is, which the lights are set up for. */
export const FRONT_LEFT = Math.atan2(-0.87, -0.5);

/** The bench press's own, as its pictures were rendered. */
const BENCH = {
  camera: { eye: [2.3, 1.62, 1.42], look: [0.16, 0.42, 0.84], fov: 50, shift: [0, -0.06], focus: 2.12, stop: 1.4 } satisfies Camera,
  night: [
    { power: 20, at: [0.2, 0.75, 2.4], size: [0.7, 0.35], aim: [0.05, 0.42, 0.7], spread: 48 },
    { power: 24, at: [-1.6, -0.7, 1.4], size: [0.25, 1.6], aim: [0, 0.4, 0.8], spread: 90, colour: WARM },
    { power: 6, at: [2.3, -0.7, 1.7], size: [0.3, 1.4], aim: [0.8, 0.42, 1.0], spread: 70 },
    { power: 6, at: [-0.9, 0, 1.7], size: [0.8, 0.5], aim: [0.2, 0.45, 0.9], spread: 110 },
  ] satisfies Light[],
  day: [
    { power: 34, at: [0.4, 0.8, 3.4], size: [3.2, 3], aim: [0, 0.3, 0.6], spread: 170 },
    { power: 12, at: [2.8, -0.6, 2.2], size: [1.6, 1.6], aim: [0.2, 0.4, 0.9], spread: 140 },
  ] satisfies Light[],
};

// ---- The shapes, each made once.

const kept = new Map<string, BufferGeometry>();
function shape(name: string, make: () => BufferGeometry) {
  let geometry = kept.get(name);
  if (!geometry) kept.set(name, (geometry = make()));
  return geometry;
}
const pieces = new Map<PropName, ReturnType<typeof propGeometries>>();
function piecesOf(name: PropName) {
  let own = pieces.get(name);
  if (!own) pieces.set(name, (own = propGeometries(name)));
  return own;
}

type Outline = [number, number][];
type PlateShape = { w: number; dish: number; at: number; size: number; steel: number; label?: string; outline: Outline };
const plateShapes = iron.plates as unknown as Record<string, PlateShape>;
const barShapes = iron.bar as unknown as Record<'shaft' | 'collar' | 'sleeve', Outline>;
/** Sides enough for a plate's rim to look round, and for the bar's. */
const ROUND = 72;
const SLIM = 32;

/** What's printed on plates. */
export const LABELS = [...new Set(Object.entries(plateShapes).map(([name, p]) => p.label ?? name))];

/** The face a plate's weight is printed on: twice as wide as it's tall, upright, facing out along the bar. */
const facing = new Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0));
const printed = (name: string, { w, dish, at, size }: PlateShape) =>
  shape(`print ${name}`, () => {
    const high = size * 1.41;
    return new PlaneGeometry(high * 2, high).applyMatrix4(facing.clone().setPosition(w - dish + 0.0008, 0, at));
  });

const radii = rigFile.radius as Record<string, number>;

/**
 * The shoot of an exercise with a clip, its bar still empty. Null for one without. Without `posts` what a cable and a
 * pull-up bar hang from is left out: words can stand beside the lifter then.
 */
export function shootOf(exercise: Pick<Exercise, 'name' | 'muscle'>, { posts = true } = {}): Shoot | null {
  const clip = exerciseClip(exercise.name);
  if (!clip) return null;
  const shot = shots[clip.id] ?? {};
  const worked = exerciseMuscles(exercise.name, exercise.muscle);
  const behind = facingWorked(worked) > 0;
  // The skull crusher's clip has an EZ bar, but its plates are counted, and shown, on a straight one.
  const barbell = clip.held === 'barbell' && (!clip.barProp || (clip.barProp === 'ezBar' && !ownBar(exercise.name)));
  const rest = shot.p ?? 0.75;
  const poser = createPoser();
  const mechanism = createMechanism(clip, poser);

  // ---- The camera: on the side the muscles are on, or beside the bar, and as close as the lifter alone allows.

  const whole = shot.focus ? shot.focus === 'all' : worked[0] !== undefined && legs.includes(worked[0].muscle);
  const side = behind ? 1 : -1;
  const from = new Vector3(...(shot.dir ?? (barbell ? [2.1, 1.25 * side, 0.45] : [1.15, 1.6 * side, 0.34])));
  poser.solve(clip, poseAt(clip, rest));
  const seen: Ball[] = rigBones.flatMap((bone, i) => {
    const part = bone.name.split('.')[0];
    if (!whole && ['shin', 'foot', 'toe'].includes(part)) return [];
    const r = radii[part] ?? 0.05;
    const top = { at: new Vector3().setFromMatrixPosition(poser.posed[i]), r };
    // Only the top of a thigh, where it leaves the picture.
    if (!whole && part === 'thigh') return [top];
    return [top, { at: new Vector3(0, poser.lengths[i], 0).applyMatrix4(poser.posed[i]), r }];
  });
  const band = shot.band ?? { top: 0.285, bottom: whole ? 0.2 : 0.23, side: 0.04 };
  const framed = frameView(seen, from, FOV, STAGE.width / STAGE.height, band, UP);
  const bar = new Vector3().setFromMatrixPosition(poser.held[0]);

  // The bench press has its own, round a bar held where its pictures have it.
  const own = shot.bench ? BENCH : null;
  const place = new Matrix4();
  if (own) place.makeTranslation(HELD[0] - bar.x, HELD[1] - bar.y, HELD[2] - bar.z);
  const camera: Camera = own?.camera ?? {
    eye: framed.eye.toArray(),
    look: framed.target.toArray(),
    fov: FOV,
    shift: [0, bandShift(band)],
    focus: framed.distance,
    stop: 1.6,
  };

  const lens = cameraOf(camera);
  const held = bar.clone().applyMatrix4(place);
  const barAt = (metres: number) => spot(lens, held.x + metres, held.y, held.z);

  /** Round the near sleeve, and as far past its end as plates come from. */
  function sleeveArea(): Area {
    const seen = [SHOULDER, END + 0.16].map(barAt);
    const [left, right, top, foot] = [
      Math.min(...seen.map(({ x, k }) => x - BIGGEST * k)),
      Math.max(...seen.map(({ x, k }) => x + BIGGEST * k)),
      Math.min(...seen.map(({ y, k }) => y - BIGGEST * k)),
      Math.max(...seen.map(({ y, k }) => y + BIGGEST * k)),
    ];
    const [x, y] = [Math.max(-BLEED, Math.floor(left / 4) * 4 - 20), Math.max(0, Math.floor(top / 4) * 4 - 20)];
    const [width, height] = [Math.min(STAGE.width + BLEED, Math.ceil(right / 4) * 4 + 20) - x, Math.min(STAGE.height, Math.ceil(foot / 4) * 4 + 20) - y];
    return { x, y, width, height };
  }

  const { x, y } = framed.target;
  const turn = Math.atan2(from.y, from.x) - FRONT_LEFT;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const about = ([a, b, c]: Vec3): Vec3 => [a * cos - b * sin + x, a * sin + b * cos + y, c];
  const height = Math.max(0.35, Math.min(1.2, framed.target.z));
  const round = (rig: Light[]) => rig.map((l): Light => ({ ...l, at: about(l.at), aim: [x, y, height] }));
  const night = own?.night ?? round(NIGHT);
  if (barbell && !own) {
    // One more along the bar, for the faces of its plates.
    const at: Vec3 = [2.3, bar.y - Math.sign(from.y) * 1.15, bar.z + 0.6];
    night.push({ power: 6, at, size: [0.3, 1.4], aim: [0.8, bar.y, bar.z - 0.1], spread: 70 });
  }
  const floor = own ? { x: 0, y: 0.3, r: 2.4 } : { x, y, r: 1.5 };

  // The number stands upright, straight on to the camera, a little behind the lifter's middle; at the bench, on the bar.
  const eye = new Vector3(...camera.eye);
  const ahead = new Vector3(...camera.look).sub(eye).setZ(0).normalize();
  const deep = own ? ahead.dot(new Vector3(...HELD)) : ahead.dot(framed.target) + CLEAR;

  // ---- What's there, and what each thing goes with.

  const things: Thing[] = [];
  const follows: ((out: Matrix4) => void)[] = [];
  const put = (geometry: BufferGeometry, finish: Finish, follow: (out: Matrix4) => void) => {
    things.push({ geometry, finish, place: new Matrix4(), solid: 1 });
    follows.push(follow);
  };
  const ground = new Matrix4().makeScale(floor.r, floor.r, 1).setPosition(floor.x - place.elements[12], floor.y - place.elements[13], 0);
  // In small pieces: a simulator leaves out some that reach far out of the picture.
  put(shape('floor', () => new RingGeometry(0, 1, 72, 10)), 'floor', (m) => m.copy(ground));

  /** A point along the bar, from its middle: on the near side, or turned round on the far one. */
  const onBar = (way: 1 | -1, along: () => number) => (m: Matrix4) => {
    const { elements: e } = poser.held[0];
    m.set(way, 0, 0, e[12] + way * along(), 0, way, 0, e[13], 0, 0, 1, e[14], 0, 0, 0, 1);
  };
  if (barbell) {
    put(shape('shaft', () => latheGeometry(barShapes.shaft, SLIM)), 'knurl', onBar(1, () => 0));
    for (const way of [1, -1] as const) {
      put(shape('collar', () => latheGeometry(barShapes.collar, SLIM)), 'steel', onBar(way, () => 0));
      put(shape('sleeve', () => latheGeometry(barShapes.sleeve, SLIM)), 'steel', onBar(way, () => 0));
    }
  } else {
    for (const { prop, at } of heldProps(clip))
      for (const { material, geometry } of piecesOf(prop)) {
        if (!posts && prop === 'pullupBar' && material !== 'steel') continue;
        put(geometry, material, (m) => m.copy(poser.held[at]));
        things[things.length - 1].held = true;
      }
  }
  if (clip.feetProp) for (const { material, geometry } of piecesOf(clip.feetProp.prop)) put(geometry, material, (m) => m.copy(poser.feet));
  mechanism.fixed.forEach((fixed, n) => {
    if (!posts && fixed.prop === 'cableTower') return;
    // The arm turns about the clip's pivot, which is in the world: in the piece's own space here.
    const pivot = new Vector3(...(clip.arc ?? [0, 0, 0])).applyMatrix4(fixed.matrix.clone().invert());
    for (const { material, moves, geometry } of piecesOf(fixed.prop)) {
      // Flat steel gives a lamp back all at once, so the leg press has its rails painted like the rest of it.
      const finish = fixed.prop === 'legPress' && material === 'steel' ? 'frame' : material;
      put(geometry, finish, (m) => {
        m.copy(fixed.matrix);
        if (moves) m.multiply(movingMatrix(moves, mechanism.lifts[n], mechanism.turns[n], pivot));
      });
    }
  });
  const [across, along, over] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < (clip.cables ? 3 : clip.band ? 1 : 0); i++) {
    const line = shape('line', () => new CylinderGeometry(1, 1, 1, 10));
    put(line, clip.band ? 'knurl' : i > 0 && clip.rope ? 'pad' : 'steel', (m) => {
      const cable = poser.cables[i];
      const length = along.subVectors(cable.to, cable.from).length();
      if (i >= poser.cables.count || length < 1e-4) return m.makeScale(0, 0, 0);
      along.divideScalar(length);
      if (Math.abs(along.x) < 0.9) across.set(1, 0, 0);
      else across.set(0, 1, 0);
      over.crossVectors(across, along).normalize();
      across.crossVectors(along, over);
      m.makeBasis(across.multiplyScalar(cable.r), along.multiplyScalar(length), over.multiplyScalar(cable.r));
      return m.setPosition(cable.from.add(cable.to).multiplyScalar(0.5));
    });
  }

  // ---- The plates, after everything else, as they change.

  const bare = things.length;
  let slides: Slide[] = [];
  let time = 0;
  function load(next: Slide[], unit: Unit) {
    slides = next;
    things.length = follows.length = bare;
    slides.forEach((slide) => {
      const name = `${unit === 'lb' ? 'lb' : ''}${slide.weight}`;
      const plate = plateShapes[name];
      const where = () => SHOULDER + slide.at + slideAt(slide, time).off;
      const outline = shape(`plate ${name}`, () => latheGeometry(plate.outline, ROUND));
      for (const way of [-1, 1] as const) put(outline, plate.steel ? 'plate' : 'iron', onBar(way, where));
      put(printed(name, plate), plate.steel ? 'darkInk' : 'ink', onBar(1, where));
      // Printed on the near one, so it goes where that does.
      Object.assign(things[things.length - 1], { label: plate.label ?? name, place: things[things.length - 2].place });
    });
  }

  const [frames, bones] = [0, 1].map(() => Array.from({ length: BONE_COUNT }, () => new Matrix4()));
  const middle = new Vector3();
  const chest = rigBones.findIndex((b) => b.name === 'chest');
  const away = rest >= 0.5 ? 0 : 1;

  function pose(p: number, t = 0) {
    time = t;
    poser.solve(clip!, poseAt(clip!, p));
    mechanism.update();
    for (let i = 0; i < BONE_COUNT; i++) bones[i].multiplyMatrices(frames[i].multiplyMatrices(place, poser.posed[i]), STORED[i]);
    things.forEach((thing, i) => {
      follows[i](thing.place);
      thing.place.premultiply(place);
    });
    slides.forEach((slide, i) => {
      const { alpha } = slideAt(slide, t);
      for (let k = 0; k < 3; k++) things[bare + i * 3 + k].solid = alpha;
    });
    middle.setFromMatrixPosition(poser.posed[chest]).applyMatrix4(place);
  }

  // ---- The rows all of that is on.

  const rows = { near: { top: STAGE.height, foot: 0 }, far: { top: STAGE.height, foot: 0 } };
  /** Makes room for one part, `r` thick round these points. */
  function hold(points: Vector3[], r: number, ground = false) {
    const reach = { top: STAGE.height, foot: 0, near: Infinity, far: -Infinity };
    for (const point of points) {
      const depth = point.clone().sub(eye).dot(new Vector3(...lens.forward));
      const { y: at, k } = spot(lens, point.x, point.y, point.z);
      // What comes past the camera could be anywhere.
      const [top, foot] = depth < 0.2 ? [0, STAGE.height] : [at - r * k - MARGIN, at + r * k + MARGIN];
      reach.top = Math.min(reach.top, top);
      reach.foot = Math.max(reach.foot, foot);
      const deepness = ahead.dot(point);
      reach.near = Math.min(reach.near, deepness - r);
      reach.far = Math.max(reach.far, deepness + r);
    }
    for (const row of ground ? [rows.near] : [...(reach.near < deep ? [rows.near] : []), ...(reach.far > deep ? [rows.far] : [])]) {
      // In fours, which are whole pixels at every sharpness.
      row.top = Math.min(row.top, Math.max(0, Math.floor(reach.top / 4) * 4));
      row.foot = Math.max(row.foot, Math.min(STAGE.height, Math.ceil(reach.foot / 4) * 4));
    }
  }
  const corners = (geometry: BufferGeometry) => {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    return Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z));
  };
  for (const p of [rest, (rest + away) / 2, away]) {
    pose(p);
    rigBones.forEach((bone, i) => {
      const ends = [0, poser.lengths[i]].map((l) => new Vector3(0, l, 0).applyMatrix4(poser.posed[i]).applyMatrix4(place));
      hold(ends, (radii[bone.name.split('.')[0]] ?? 0.05) * 1.3);
    });
    for (const thing of things) {
      if (thing.finish !== 'floor' && thing.place.determinant() !== 0) hold(corners(thing.geometry).map((v) => v.applyMatrix4(thing.place)), 0);
    }
    if (barbell) {
      const at = new Vector3().setFromMatrixPosition(poser.held[0]).applyMatrix4(place);
      for (const x of [SHOULDER, END, -SHOULDER, -END]) hold([at.clone().setX(at.x + x)], BIGGEST);
    }
  }
  for (const far of [0, 0.35, 0.7, 1]) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 8) * Math.PI;
      hold([new Vector3(floor.x + Math.cos(a) * far * floor.r, floor.y + Math.sin(a) * far * floor.r, place.elements[14])], 0.05, true);
    }
  }

  return {
    clip,
    poser,
    place,
    camera,
    sheet: [ahead.x, ahead.y, 0, deep],
    floor,
    lights: { night, day: own?.day ?? round(DAY) },
    frames,
    bones,
    things,
    glow: exerciseGlow(exercise),
    rows,
    middle,
    rest,
    away,
    barbell: barbell ? { ends: endsOf(barAt), plates: barAt(SHOULDER + 0.06), area: sleeveArea() } : null,
    load,
    pose,
  };
}
