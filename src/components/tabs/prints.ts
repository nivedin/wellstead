import {
  FilterMode,
  ImageFormat,
  MipmapMode,
  processUniforms,
  Skia,
  TileMode,
  type SkImage,
  type SkRuntimeEffect,
} from '@shopify/react-native-skia';
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';

import { glowParts, LIT, make, TINT, tintOf } from '@/components/one/body';
import { loadPictures, type Picture, type Side } from '@/components/one/pictures';
import * as lifters from '@/components/table/art';
import type { AccentId } from '@/constants/accents';
import type { Muscle } from '@/db/types';
import { exerciseClip } from '@/lib/exercise-clips';
import { exerciseGlow, lookOf, type Figure, type Glow } from '@/lib/one/scenes';
import { BOX, type Pose } from '@/lib/tabs/line';
import { FIGURE } from '@/lib/table/lifter';

import * as art from './art';

/**
 * A small picture of the body, its muscles lit in the accent: someone doing an exercise, or standing in the line-up,
 * where by night one further off is in less light.
 */
export type Print =
  | { of: 'lifter'; name: string; muscle: Muscle }
  | {
      of: 'line';
      pose: Pose;
      glow: Glow;
      far?: boolean;
      /** For a row, where they stand no taller than a thumb: half as fine, and lit in steps. */
      small?: boolean;
    };
export type PrintLook = { dark: boolean; accent: AccentId };
/** How large what a print is of is drawn, and the part of that its picture covers. */
export type Frame = { box: { width: number; height: number }; on: Picture['to'] };
/** A print as a file, for a view; and unpacked, for a canvas. */
export type Still = Frame & { uri: string };
export type Raster = Frame & { image: SkImage };

/** Muscles lit by their masks. */
const lit = make(`uniform shader plain;
uniform shader lit;
uniform float2 size;
uniform float soft;${LIT}${TINT}
half4 main(float2 p) {
  half4 c = tinted(mix(plain.eval(p), lit.eval(p), litAt(p)));
  return soft > 0.0 ? c * clamp((1.0 - length((p - size / 2.0) / (size / 2.0))) / soft, 0.0, 1.0) : c;
}`);
/** Muscles lit already. */
const posed = make(`uniform shader plain;
uniform float2 size;
uniform float soft;${TINT}
half4 main(float2 p) {
  half4 c = tinted(plain.eval(p));
  return c * clamp((1.0 - length((p - size / 2.0) / (size / 2.0))) / soft, 0.0, 1.0);
}`);

type Plan = Frame & {
  effect: SkRuntimeEffect;
  uniforms: Record<string, number | number[]>;
  sides: { side: Side; names: string[] }[];
  /** In pixels. */
  size: { width: number; height: number };
};

/** A lifter is cut from a larger picture, so it goes soft towards its edges, over this much of the way in. */
const SOFT = 0.4;
/** Pixels to a point of a print. */
const LIFTER = 3;
const LINE = 2;
const SMALL = 1;

/** Small ones are lit in quarters: no one could see the difference, and workouts that are much the same share one. */
const lightOf = (print: Extract<Print, { of: 'line' }>): Glow =>
  print.glow.map((v) => (print.small ? (v > 0 ? Math.max(1, Math.round(v * 4)) / 4 : 0) : Math.round(v * 100) / 100));

function planOf(print: Print, { dark, accent }: PrintLook): Plan {
  const tint = tintOf(accent);
  const maskNames = (name: string) => [0, 1, 2, 3].map((i) => `${name}-${i}`);
  if (print.of === 'line') {
    const side = dark ? art.dark : art.light;
    const name = `line-${print.pose}${print.far && dark ? '-far' : ''}`;
    const { x, y, width, height } = (side as Side)[`${name}-0`];
    const fine = print.small ? SMALL : LINE;
    const size = { width: width * fine, height: height * fine };
    return {
      box: BOX,
      on: { x, y, width, height },
      size,
      effect: lit,
      uniforms: { ...tint, ...glowParts(lightOf(print)), size: [size.width, size.height], soft: 0 },
      sides: [
        { side, names: [`${name}-0`, `${name}-1`] },
        { side: art.mask, names: maskNames(name) },
      ],
    };
  }
  const side = dark ? lifters.dark : lifters.light;
  const size = { width: FIGURE.width * LIFTER, height: FIGURE.height * LIFTER };
  const frame = { box: FIGURE, on: { x: 0, y: 0, ...FIGURE }, size };
  const shared = { ...tint, size: [size.width, size.height], soft: SOFT };
  const clip = exerciseClip(print.name)?.id;
  if (clip && (side as Side)[`lifter-${clip}`]) return { ...frame, effect: posed, uniforms: shared, sides: [{ side, names: [`lifter-${clip}`] }] };
  const figure = lookOf(print, false) as Figure;
  return {
    ...frame,
    effect: lit,
    uniforms: { ...shared, ...glowParts(exerciseGlow(print)) },
    sides: [
      { side, names: [`${figure}-0`, `${figure}-1`] },
      { side: lifters.mask, names: maskNames(figure) },
    ],
  };
}

/** Draws a plan. It's done without the graphics chip, so it asks nothing of what's on the screen meanwhile. */
function drawn({ effect, uniforms, size }: Plan, pictures: Picture[]): SkImage {
  const surface = Skia.Surface.Make(size.width, size.height);
  if (!surface) throw new Error('No room for a picture');
  const paint = Skia.Paint();
  paint.setShader(
    effect.makeShaderWithChildren(
      processUniforms(effect, uniforms),
      pictures.map(({ image }) =>
        image.makeShaderOptions(
          TileMode.Clamp,
          TileMode.Clamp,
          FilterMode.Linear,
          MipmapMode.None,
          Skia.Matrix().scale(size.width / image.width(), size.height / image.height()),
        ),
      ),
    ),
  );
  surface.getCanvas().drawPaint(paint);
  surface.flush();
  return surface.makeImageSnapshot();
}

/** Changed when a print would come out another way than the ones already kept on the phone. */
const VERSION = 1;
/** So many are kept: past this they're all made again as they're wanted. */
const MOST = 600;

let folder: Directory | null = null;
function openFolder(): Directory {
  if (folder?.exists) return folder;
  const made = new Directory(Paths.cache, `prints-${VERSION}`);
  if (made.exists && made.list().length > MOST) made.delete();
  if (!made.exists) made.create({ intermediates: true, idempotent: true });
  folder = made;
  return made;
}

/** A short name for a long key. */
function short(key: string): string {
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

export const printKey = (print: Print, look: PrintLook): string =>
  JSON.stringify([
    print.of === 'line' ? [print.pose, !!print.far && look.dark, !!print.small, lightOf(print)] : [print.name, print.muscle],
    look.dark,
    look.accent,
  ]);

/** Something to be made, and who it's for. */
type Wish = { make: () => Promise<unknown>; told: Set<(made: never) => void> };
/** In the order they were wished for. */
const wishes = new Map<string, Wish>();
let making = false;

/** Lets the app do whatever else it has to. */
const pause = () => new Promise<void>((go) => setTimeout(go, 0));

/** They're made one at a time, with a pause between two of them. */
async function grant() {
  if (making) return;
  making = true;
  while (wishes.size > 0) {
    await pause();
    const next = wishes.entries().next().value;
    if (!next) break;
    const [key, mine] = next;
    // Without its picture a row still says all it has to; one that failed is tried again the next time it's shown.
    const made = await mine.make().catch(() => null);
    // It may have been taken back meanwhile, and wished for again: that one's still to come.
    if (wishes.get(key) === mine) wishes.delete(key);
    if (made !== null) for (const tell of mine.told) tell(made as never);
  }
  making = false;
}

/** Tells once it's made; what this returns takes the wish back, and what no one's waiting for any more isn't made. */
function wish<T>(key: string, make: () => Promise<T>, tell: (made: T) => void): () => void {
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

const read = async ({ sides }: Plan) => (await Promise.all(sides.map(({ side, names }) => loadPictures(side, names)))).flat();

/** Writes a print where it goes, whole or not at all. */
function save(image: SkImage, file: File): string {
  const part = new File(openFolder(), `${file.name}.part`);
  part.writeSync(image.encodeToBytes(ImageFormat.WEBP, 92));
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
    `still ${key}`,
    async () => {
      const had = stills.get(key);
      if (had) return had;
      const plan = planOf(print, look);
      const { box, on } = plan;
      const file = fileOf(key, plan);
      const uri = file.exists ? file.uri : save(drawn(plan, await read(plan)), file);
      const still = { box, on, uri };
      stills.set(key, still);
      return still;
    },
    tell,
  );
}

/** How far out of focus someone just passed is, in points of their box; and how many of those a pixel takes. */
const BLUR = 3.5;
const COARSE = 2;

/** One out of focus. There's nothing fine left in it, so it's small. */
function blurred({ box, on, image }: Raster): Raster {
  const around = { x: on.x - 3 * BLUR, y: on.y - 3 * BLUR, width: on.width + 6 * BLUR, height: on.height + 6 * BLUR };
  const [width, height] = [Math.ceil(around.width / COARSE), Math.ceil(around.height / COARSE)];
  const surface = Skia.Surface.Make(width, height);
  if (!surface) throw new Error('No room for a picture');
  const paint = Skia.Paint();
  paint.setImageFilter(Skia.ImageFilter.MakeBlur(BLUR / COARSE, BLUR / COARSE, TileMode.Decal, null));
  surface
    .getCanvas()
    .drawImageRectOptions(
      image,
      { x: 0, y: 0, width: image.width(), height: image.height() },
      { x: (3 * BLUR) / COARSE, y: (3 * BLUR) / COARSE, width: on.width / COARSE, height: on.height / COARSE },
      FilterMode.Linear,
      MipmapMode.Linear,
      paint,
    );
  surface.flush();
  return { box, on: around, image: surface.makeImageSnapshot() };
}

/** Someone in the line, unpacked, for a canvas to draw without a wait: up front, by night further off, and out of focus. */
export type Stood = { near: Raster; far: Raster | null; soft: Raster };
/** Each takes up to two megabytes: so many are held, the ones used last. */
const HELD = 14;
const stood = new Map<string, Stood>();

const stoodKey = (pose: Pose, glow: Glow, look: PrintLook) => printKey({ of: 'line', pose, glow }, look);

export const stoodNow = (pose: Pose, glow: Glow, look: PrintLook) => stood.get(stoodKey(pose, glow, look)) ?? null;

/** Tells of someone once they're ready to stand in the line. What it returns takes the wish back. */
export function wantStood(pose: Pose, glow: Glow, look: PrintLook, tell: (stood: Stood) => void): () => void {
  const key = stoodKey(pose, glow, look);
  const raster = async (far: boolean): Promise<Raster> => {
    const plan = planOf({ of: 'line', pose, glow, far }, look);
    return { box: plan.box, on: plan.on, image: drawn(plan, await read(plan)) };
  };
  return wish(
    `stood ${key}`,
    async () => {
      let made = stood.get(key);
      if (!made) {
        const near = await raster(false);
        await pause();
        const far = look.dark ? await raster(true) : null;
        await pause();
        made = { near, far, soft: blurred(far ?? near) };
      }
      stood.delete(key);
      stood.set(key, made);
      if (stood.size > HELD) stood.delete(stood.keys().next().value!);
      return made;
    },
    tell,
  );
}
