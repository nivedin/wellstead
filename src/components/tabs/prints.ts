import {
  FilterMode,
  ImageFormat,
  MipmapMode,
  processUniforms,
  Skia,
  TileMode,
  type SkPaint,
  type SkRuntimeEffect,
} from '@shopify/react-native-skia';
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { createWorkletRuntime, runOnRuntimeAsync, type WorkletRuntime } from 'react-native-worklets';

import { glowParts, LIT, make, TINT } from '@/components/one/body';
import { loadPictures, masks, sideOf, type Picture, type Side } from '@/components/one/pictures';
import * as lifters from '@/components/table/art';
import type { AccentId } from '@/constants/accents';
import type { Muscle } from '@/db/types';
import { atRest } from '@/lib/at-rest';
import { exerciseClip } from '@/lib/exercise-clips';
import { tintOf } from '@/lib/one/recolor';
import { exerciseGlow, lookOf, type Figure, type Glow } from '@/lib/one/scenes';
import { BOX, type Pose } from '@/lib/tabs/stance';
import { FIGURE, standingLarge } from '@/lib/table/lifter';

import * as art from './art';

/** A picture of the body, its muscles lit in the accent: someone doing an exercise, `large` where it's the one there, or standing for a workout. */
export type Print = { of: 'lifter'; name: string; muscle: Muscle; large?: boolean } | { of: 'line'; pose: Pose; glow: Glow };
export type PrintLook = { dark: boolean; accent: AccentId };
/** How large what a print is of is drawn, and the part of that its picture covers. */
type Frame = { box: { width: number; height: number }; on: Picture['to'] };
/** A print as a file. */
export type Still = Frame & { uri: string };

/** One cut from a larger picture goes soft towards its edges: all round a small one, at the sides and the foot of a large one, and over that one's legs too. */
const WHOLE = 0;
const ROUND = 1;
const STAGED = 2;
const LEGS = 3;
const EDGES = `uniform float2 size;
uniform float edges;
float shown(float2 p) {
  float2 at = p / size;
  if (edges == 1.0) return clamp((1.0 - length(at * 2.0 - 1.0)) / 0.4, 0.0, 1.0);
  if (edges == 0.0) return 1.0;
  float over = edges == 3.0 ? smoothstep(0.0, 0.3, at.y) : 1.0;
  return over * smoothstep(0.0, 0.24, at.x) * smoothstep(0.0, 0.18, 1.0 - at.x) * smoothstep(0.02, 0.36, 1.0 - at.y);
}`;
/** Muscles lit by their masks. */
const lit = make(`uniform shader plain;
uniform shader lit;
${EDGES}${LIT}${TINT}
half4 main(float2 p) {
  return tinted(mix(plain.eval(p), lit.eval(p), litAt(p))) * shown(p);
}`);
/** Muscles lit already. */
const posed = make(`uniform shader plain;
${EDGES}${TINT}
half4 main(float2 p) {
  return tinted(plain.eval(p)) * shown(p);
}`);

export type Plan = Frame & {
  effect: SkRuntimeEffect;
  uniforms: Record<string, number | number[]>;
  sides: { side: Side; names: string[] }[];
  /** In pixels. */
  size: { width: number; height: number };
  /** The part of the stage the pictures are on that's drawn, where that isn't all of them. */
  area?: Picture['to'];
};

/** Pixels to a point of a print: the large lifter's points are the small one's, which it's nearly twice as large as. */
const LIFTER = 3;
const LARGE = 5.5;
const LINE = 2;

const lightOf = (glow: Glow): Glow => glow.map((v) => Math.round(v * 100) / 100);

type Lifter = Extract<Print, { of: 'lifter' }>;
/** The name of an exercise's own picture, in the middle of a rep; null for one that has the body standing, its muscles lit. */
function posedAs({ name, large = false }: Lifter): string | null {
  const own = `${large ? 'large' : 'lifter'}-${exerciseClip(name)?.id}`;
  return (lifters.dark as Side)[own] ? own : null;
}

function planOf(print: Print, { dark, accent }: PrintLook): Plan {
  const tint = tintOf(accent);
  const maskNames = (name: string) => [0, 1, 2, 3].map((i) => `${name}-${i}`);
  if (print.of === 'line') {
    const side = dark ? art.dark : art.light;
    const name = `line-${print.pose}`;
    const { x, y, width, height } = (side as Side)[`${name}-0`];
    const size = { width: width * LINE, height: height * LINE };
    return {
      box: BOX,
      on: { x, y, width, height },
      size,
      effect: lit,
      uniforms: { ...tint, ...glowParts(lightOf(print.glow)), size: [size.width, size.height], edges: WHOLE },
      sides: [
        { side, names: [`${name}-0`, `${name}-1`] },
        { side: art.mask, names: maskNames(name) },
      ],
    };
  }
  const { large = false } = print;
  const side = dark ? lifters.dark : lifters.light;
  const fine = large ? LARGE : LIFTER;
  const size = { width: FIGURE.width * fine, height: FIGURE.height * fine };
  const frame = { box: FIGURE, on: { x: 0, y: 0, ...FIGURE }, size };
  const shared = { ...tint, size: [size.width, size.height], edges: large ? STAGED : ROUND };
  const own = posedAs(print);
  if (own) return { ...frame, effect: posed, uniforms: shared, sides: [{ side, names: [own] }] };
  const figure = lookOf(print, false) as Figure;
  // The large one is cut here from One at a Time's own.
  const [bodies, where] = large ? [sideOf(dark), masks] : [side, lifters.mask];
  return {
    ...frame,
    effect: lit,
    uniforms: { ...shared, ...glowParts(exerciseGlow(print)), ...(large && figure.startsWith('legs') && { edges: LEGS }) },
    sides: [
      { side: bodies, names: [`${figure}-0`, `${figure}-1`] },
      { side: where, names: maskNames(figure) },
    ],
    area: large ? standingLarge(figure) : undefined,
  };
}

/** What's laid over all of a picture to draw it. */
function paintOf({ effect, uniforms, size, area }: Omit<Plan, 'box' | 'on' | 'sides'>, pictures: Picture[]): SkPaint {
  const paint = Skia.Paint();
  const { x, y, width, height } = area ?? pictures[0].to;
  const [across, down] = [size.width / width, size.height / height];
  const past = area ? TileMode.Decal : TileMode.Clamp;
  paint.setShader(
    effect.makeShaderWithChildren(
      processUniforms(effect, uniforms),
      pictures.map(({ image, to }) =>
        image.makeShaderOptions(
          past,
          past,
          FilterMode.Linear,
          MipmapMode.None,
          Skia.Matrix()
            .translate((to.x - x) * across, (to.y - y) * down)
            .scale((to.width * across) / image.width(), (to.height * down) / image.height()),
        ),
      ),
    ),
  );
  return paint;
}

/** Drawing one takes a phone longer than many frames, so it's done on a thread of its own. */
let apart: WorkletRuntime | null = null;

/** Draws a plan, as a WebP file's bytes. It asks nothing of the graphics chip, nor of the thread the app runs on. */
export async function drawn(plan: Omit<Plan, 'box' | 'on' | 'sides'>, pictures: Picture[], quality: number): Promise<Uint8Array> {
  apart ??= createWorkletRuntime({ name: 'pictures' });
  const { width, height } = plan.size;
  const bytes = await runOnRuntimeAsync(
    apart,
    (paint: SkPaint, format: ImageFormat) => {
      'worklet';
      const surface = Skia.Surface.Make(width, height);
      if (!surface) return null;
      surface.getCanvas().drawPaint(paint);
      surface.flush();
      const image = surface.makeImageSnapshot();
      const encoded = image.encodeToBytes(format, quality);
      image.dispose();
      surface.dispose();
      return encoded;
    },
    paintOf(plan, pictures),
    ImageFormat.WEBP,
  );
  if (!bytes) throw new Error('No room for a picture');
  return bytes;
}

/** Changed when a print would come out another way than the ones already kept on the phone, or goes by another key. */
const VERSION = 3;
/** So many are kept: past this they're all made again as they're wanted. */
const MOST = 600;

let folder: Directory | null = null;
function openFolder(): Directory {
  if (folder?.exists) return folder;
  const made = new Directory(Paths.cache, `prints-${VERSION}`);
  if (made.exists && made.list().length > MOST) made.delete();
  if (!made.exists) {
    made.create({ intermediates: true, idempotent: true });
    const before = new Directory(Paths.cache, `prints-${VERSION - 1}`);
    if (before.exists) before.delete();
  }
  folder = made;
  return made;
}

/** A short name for a long key. */
export function short(key: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < key.length; i++) {
    const code = key.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}

/** What's to be seen in it: exercises that look the same have one picture between them. */
function subject(print: Print): unknown[] {
  if (print.of === 'line') return [print.pose, lightOf(print.glow)];
  return [posedAs(print) ?? [lookOf(print, false), lightOf(exerciseGlow(print)), print.large ?? false]];
}

export const printKey = (print: Print, look: PrintLook): string => JSON.stringify([subject(print), look.dark, look.accent]);

/** Something to be made, and who it's for. */
type Wish = { make: () => Promise<Still>; told: Set<(made: Still) => void> };
/** In the order they were wished for. */
const wishes = new Map<string, Wish>();
let making = false;

/** Lets the app do whatever else it has to. */
export const pause = () => new Promise<void>((go) => setTimeout(go, 0));

/** They're made one at a time, with a pause between two of them. */
async function grant() {
  if (making) return;
  making = true;
  while (wishes.size > 0) {
    await pause();
    await atRest();
    const next = wishes.entries().next().value;
    if (!next) break;
    const [key, mine] = next;
    // Without its picture a row still says all it has to; one that failed is tried again the next time it's shown.
    const made = await mine.make().catch(() => null);
    // It may have been taken back meanwhile, and wished for again: that one's still to come.
    if (wishes.get(key) === mine) wishes.delete(key);
    if (made) for (const tell of mine.told) tell(made);
  }
  making = false;
}

/** Tells once it's made; what this returns takes the wish back, and what no one's waiting for any more isn't made. */
function wish(key: string, make: Wish['make'], tell: (made: Still) => void): () => void {
  const mine = wishes.get(key) ?? { make, told: new Set() };
  wishes.set(key, mine);
  mine.told.add(tell);
  grant();
  return () => {
    mine.told.delete(tell);
    if (mine.told.size === 0 && wishes.get(key) === mine) wishes.delete(key);
  };
}

/** The print in the phone's cache, or where it goes. A picture that's changed since is another's. */
function fileOf(key: string, { sides }: Plan): File {
  const from = sides.flatMap(({ side, names }) => names.map((name) => Asset.fromModule(side[name].source).hash)).join();
  return new File(openFolder(), `${short(key + from)}.webp`);
}

const stills = new Map<string, Still>();

export const read = async ({ sides }: Pick<Plan, 'sides'>) => (await Promise.all(sides.map(({ side, names }) => loadPictures(side, names)))).flat();

/** Writes a print where it goes, whole or not at all. */
function save(bytes: Uint8Array, file: File): string {
  const part = new File(openFolder(), `${file.name}.part`);
  part.writeSync(bytes);
  part.moveSync(file, { overwrite: true });
  return file.uri;
}

/** A print as a file, if it's known already. */
export const stillNow = (print: Print, look: PrintLook) => stills.get(printKey(print, look)) ?? null;

/** Lets go of a print whose file can't be read: the phone clears its cache when it's short of room. */
export function forgetStill(print: Print, look: PrintLook) {
  const key = printKey(print, look);
  const had = stills.get(key);
  stills.delete(key);
  if (!had) return;
  try {
    new File(had.uri).delete();
  } catch {
    // Gone already.
  }
}

/** Tells of a print as a file: made the first time it's wanted, and kept. What it returns takes that back. */
export function wantStill(print: Print, look: PrintLook, tell: (still: Still) => void): () => void {
  const key = printKey(print, look);
  return wish(
    key,
    async () => {
      const had = stills.get(key);
      if (had) return had;
      const plan = planOf(print, look);
      const { box, on } = plan;
      const file = fileOf(key, plan);
      const uri = file.exists ? file.uri : save(await drawn(plan, await read(plan), 92), file);
      const still = { box, on, uri };
      stills.set(key, still);
      return still;
    },
    tell,
  );
}
