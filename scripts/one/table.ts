/**
 * Draws the lifters beside the names in the workout's table, and the large ones of Profile's lifts, in a browser, with the
 * studio the app draws its own with. `table.mjs` runs it, and says how.
 */
import { Vector3 } from 'three';

import * as one from '@/components/one/art';
import { LABELS, shootOf, type Area, type Shoot } from '@/components/one/studio/shoot';
import { createStudio, type Studio } from '@/components/one/studio/studio';
import { exerciseLibrary } from '@/db/exercise-library';
import type { Exercise } from '@/db/types';
import { clipNames, exerciseClip } from '@/lib/exercise-clips';
import { poseAt } from '@/lib/motion/clips';
import { createPoser, rigBones } from '@/lib/motion/solver';
import { camera, spot } from '@/lib/one/camera';
import { loaded } from '@/lib/one/iron';
import { BLEED, type Figure } from '@/lib/one/scenes';
import { FIGURE, framed, platesOn, REP_FRAMES, standing, STANDING, type Seen } from '@/lib/table/lifter';

// ---- Taking them

const PASSES = 256;
const SHARP = 3;
/** The large ones', in pixels to a point of the small ones: they're drawn nearly twice as wide. */
const LARGE = 5.5;

function open(model: ArrayBuffer): Studio {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false })!;
  gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('EXT_color_buffer_half_float');
  // The plates' numbers.
  const [wide, high, across] = [256, 128, 4];
  const sheet = document.createElement('canvas');
  sheet.width = wide * across;
  sheet.height = high * Math.ceil(LABELS.length / across);
  const ink = sheet.getContext('2d', { willReadFrequently: true })!;
  Object.assign(ink, { font: '700 100px Helvetica Neue', textAlign: 'center', textBaseline: 'middle', fillStyle: '#fff' });
  LABELS.forEach((label, i) => ink.fillText(label, ((i % across) + 0.5) * wide, (Math.floor(i / across) + 0.5) * high + 2));
  const pixels = new Uint8Array(ink.getImageData(0, 0, sheet.width, sheet.height).data);
  const studio = createStudio(gl as never, model, { pixels, width: sheet.width, height: sheet.height, labels: LABELS, across });
  const problem = studio.ready();
  if (problem) throw new Error(problem);
  return studio;
}

/** A shoot's picture, both its parts on one: `SHARP` pixels to a point, from the rows' top and `BLEED` left of the stage. */
function take(studio: Studio, shoot: Shoot, dark: boolean, passes = PASSES): { canvas: HTMLCanvasElement; x: number; y: number } {
  studio.show(shoot, dark);
  studio.start(SHARP, dark);
  studio.posed();
  for (let i = 0; i < passes; i++) studio.pass(i);
  const width = studio.print(passes);
  const from = studio.read();
  const pixels = new Uint8ClampedArray(from.length);
  for (let i = 0; i < from.length; i += 4) {
    const a = (pixels[i + 3] = from[i + 3]);
    if (a > 0) for (let k = 0; k < 3; k++) pixels[i + k] = (from[i + k] * 255) / a;
  }
  const both = document.createElement('canvas');
  both.width = width;
  both.height = from.length / 4 / width;
  both.getContext('2d')!.putImageData(new ImageData(pixels, width), 0, 0);
  const { near, far } = shoot.rows;
  const [front, back] = [near, far].map(({ top, foot }) => Math.round((foot - top) * SHARP));
  const top = Math.min(near.top, far.top);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = (Math.max(near.foot, far.foot) - top) * SHARP;
  const g = canvas.getContext('2d')!;
  g.drawImage(both, 0, front, width, back, 0, (far.top - top) * SHARP, width, back);
  g.drawImage(both, 0, 0, width, front, 0, (near.top - top) * SHARP, width, front);
  return { canvas, x: -BLEED, y: top };
}

type Shown = { canvas: HTMLCanvasElement; x: number; y: number };
/** Lifters as large as they are beside a name, side by side; `soft` goes soft towards the edges, as the app has the rest do. */
function small(all: Shown[], area: Area, { soft = false, sharp = SHARP } = {}): { png: string; box: number[] } {
  const [width, height] = [FIGURE.width * sharp, FIGURE.height * sharp];
  const out = document.createElement('canvas');
  Object.assign(out, { width: width * all.length, height });
  all.forEach((shown, i) => {
    const one = document.createElement('canvas');
    Object.assign(one, { width, height });
    const g = one.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    const k = width / area.width;
    g.setTransform(k, 0, 0, k, -area.x * k, -area.y * k);
    g.drawImage(shown.canvas, shown.x, shown.y, shown.canvas.width / SHARP, shown.canvas.height / SHARP);
    if (soft) {
      g.setTransform(width / 2, 0, 0, height / 2, width / 2, height / 2);
      g.globalCompositeOperation = 'destination-in';
      const round = g.createRadialGradient(0, 0, 0.6, 0, 0, 1);
      round.addColorStop(0, '#000');
      round.addColorStop(1, 'transparent');
      g.fillStyle = round;
      g.fillRect(-1, -1, 2, 2);
    }
    out.getContext('2d')!.drawImage(one, i * width, 0);
  });
  return { png: out.toDataURL('image/png'), box: [area.x, area.y, area.width, area.height] };
}

/** One of One at a Time's own pictures, by the place it has there. */
async function fromOne({ source, x, y, width, height }: { source: number } & Area): Promise<Shown> {
  const image = new Image();
  // Bundled here, a picture is its own address.
  image.src = String(source);
  await image.decode();
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: width * SHARP, height: height * SHARP });
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, x, y };
}

const WANT = new RegExp(new URLSearchParams(location.search).get('only') ?? '.');

async function draw() {
  const studio = open(await (await fetch('body.bin')).arrayBuffer());
  const send = async (name: string, { png, box }: { png: string; box: number[] }) => {
    await fetch(`/save?name=${encodeURIComponent(name)}&box=${box.join()}`, { method: 'POST', body: png });
  };
  const named = (name: string) => exerciseLibrary.find((e) => e.name === name)!;

  for (const side of ['dark', 'light'] as const) {
    const dark = side === 'dark';
    const seen = new Set<string>();
    for (const name of clipNames) {
      const { id } = exerciseClip(name)!;
      const [still, rep, large] = ['lifter', 'rep', 'large'].map((kind) => `${side}/${kind}-${id}`);
      const besideName = WANT.test(still) || WANT.test(rep);
      // Only a lift with weights has an estimated 1RM to follow.
      const lifts = WANT.test(large) && clipNames.some((one) => exerciseClip(one)!.id === id && named(one).kind === 'weight_reps');
      if (seen.has(id) || !(besideName || lifts)) continue;
      seen.add(id);
      const exercise = named(name);
      const shoot = shootOf(exercise)!;
      if (shoot.barbell) shoot.load(loaded(platesOn(exercise), 'kg'), 'kg');
      shoot.pose(shoot.rest);
      const shown = take(studio, shoot, dark);
      const area = framed(id, seenIn(shown, exercise, shoot));
      if (lifts) await send(large, small([shown], area, { sharp: LARGE }));
      if (!besideName) continue;
      await send(still, small([shown], area));
      // The rep it does when a set is logged, from just off that picture to its other end.
      const moments = Array.from({ length: REP_FRAMES }, (_, i) => {
        shoot.pose(shoot.rest + (shoot.away - shoot.rest) * ((i + 1) / REP_FRAMES));
        return take(studio, shoot, dark, PASSES / 4);
      });
      await send(rep, small(moments, area, { sharp: 2 }));
    }
  }
  for (const figure of Object.keys(STANDING) as Figure[]) {
    for (const [side, count] of [['dark', 2], ['light', 2], ['mask', 4]] as const) {
      for (let i = 0; i < count; i++) {
        if (!WANT.test(`${side}/${figure}-${i}`)) continue;
        const from = (one[side] as Record<string, { source: number } & Area>)[`${figure}-${i}`];
        await send(`${side}/${figure}-${i}`, small([await fromOne(from)], standing(figure), { soft: side !== 'mask' }));
      }
    }
  }
  await fetch('/done', { method: 'POST' });
}

/** Where the muscles at work, the whole lifter and their head are in a picture, in the stage's points. */
function seenIn({ canvas, x, y }: Shown, exercise: Pick<Exercise, 'name'>, shoot: Shoot): Seen {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
  const lit: { x: number; y: number }[] = [];
  const all: { x: number; y: number }[] = [];
  for (let py = 0; py < height; py += 3) {
    for (let px = 0; px < width; px += 3) {
      const i = (py * width + px) * 4;
      const [r, g, b, a] = data.subarray(i, i + 4);
      if (a < 200 || r + g + b < 60) continue;
      const at = { x: px / SHARP + x, y: py / SHARP + y };
      all.push(at);
      if (r > 60 && r > 1.6 * Math.max(g, b)) lit.push(at);
    }
  }
  const middle = (spots: typeof lit) => ({ x: mean(spots.map((p) => p.x)), y: mean(spots.map((p) => p.y)) });
  const clip = exerciseClip(exercise.name)!;
  const poser = createPoser();
  poser.solve(clip, poseAt(clip, shoot.rest));
  const bone = rigBones.findIndex(({ name }) => name === 'head');
  const at = new Vector3(0, poser.lengths[bone] / 2, 0).applyMatrix4(poser.posed[bone]);
  const head = spot(camera(shoot.camera), at.x, at.y, at.z);
  return {
    lit: { ...middle(lit), foot: share(lit.map((p) => p.y), 0.97) },
    all: { ...middle(all), top: Math.min(...ends(all)), foot: Math.max(...ends(all)) },
    head: { x: head.x, y: head.y, r: 0.13 * head.k },
  };
}

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const share = (values: number[], part: number) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * part)];
const ends = (spots: { y: number }[]) => [share(spots.map((p) => p.y), 0), share(spots.map((p) => p.y), 1)];

draw().catch((error) => fetch('/failed', { method: 'POST', body: String(error?.stack ?? error) }));
