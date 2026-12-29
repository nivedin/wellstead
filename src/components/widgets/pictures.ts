import { ImageFormat, Skia, type SkImage } from '@shopify/react-native-skia';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useReducer } from 'react';
import { AppState } from 'react-native';

import { barLookOf, barStill } from '@/components/bar/bar-picture';
import * as people from '@/components/onboarding/art';
import { glowParts, LIT, make, TINT } from '@/components/one/body';
import { masks } from '@/components/one/pictures';
import * as tabs from '@/components/tabs/art';
import { drawn, pause, read, short, type Plan } from '@/components/tabs/prints';
import type { AccentId } from '@/constants/accents';
import { atRest } from '@/lib/at-rest';
import { tintOf } from '@/lib/one/recolor';
import { startOf, type Drawn, type Note, type Shown } from '@/lib/shown';

import { drawNote } from './notes';

const lit = make(`uniform shader plain;
uniform shader lit;
uniform float lift;${LIT}${TINT}
half4 main(float2 p) {
  half4 c = tinted(mix(plain.eval(p), lit.eval(p), litAt(p)));
  c.rgb = min(c.rgb * lift, float3(c.a));
  return c;
}`);

const plain = make(`uniform shader plain;
uniform float lift;${TINT}
half4 main(float2 p) {
  half4 c = tinted(plain.eval(p));
  c.rgb = min(c.rgb * lift, float3(c.a));
  return c;
}`);

/** What's lit in white, and the rest bright enough for the Lock Screen, which goes by how light a picture is. */
const grey = make(`uniform shader plain;
uniform shader lit;${LIT}
float lightOf(half4 c) {
  return dot(c.rgb, float3(0.3, 0.59, 0.11)) / max(c.a, 0.001);
}
half4 main(float2 p) {
  half4 c = plain.eval(p);
  float body = 0.157 + 0.95 * lightOf(c);
  float bright = clamp((lightOf(lit.eval(p)) - 0.157) * 1.75, 0.235, 1.0);
  return half4(half3(clamp(mix(body, bright, litAt(p)), 0.0, 1.0)) * c.a, c.a);
}`);

/** What the front's and the back's art are both on, in their stage's points, and how far down it the Lock Screen's goes. */
const BODY = { x: 97.7, y: 168, width: 192.7, height: 559.4 };
const HEAD = { ...BODY, height: 202.8 };
/** And of the one resting, theirs. */
const SEAT = { x: 70, y: 342, width: 280, height: 502 };
/** In the dark, someone with nothing lit is taken a little brighter, to stand out from it. */
const LIFT = 1.25;

/** Where the phone looks for them: on an iPhone what the app and its widgets share, on Android the app's own files. */
function openFolder(): Directory {
  const shared = process.env.EXPO_OS === 'ios' ? Paths.appleSharedContainers['group.com.nivedin.dailygoals'] : Paths.document;
  const folder = new Directory(shared, 'pictures');
  if (!folder.exists) folder.create({ intermediates: true, idempotent: true });
  return folder;
}

/** A picture's file is called this, with a `*` for which of the two it's for, `dark` or `light`. */
function nameOf(shown: Shown | Note, accent: AccentId): string {
  const rounded = 'glow' in shown ? { ...shown, glow: shown.glow.map((v) => Math.round(v * 50) / 50) } : shown;
  const name = short(JSON.stringify([VERSION, rounded, shown.of === 'grey' ? null : accent]));
  if (shown.of === 'lifts' || shown.of === 'number') return `${name}.jpg`;
  if (shown.of === 'bar') return `${name}.png`;
  if (shown.of === 'grey') return `${name}.webp`;
  return shown.of === 'day' ? `${name}-*.png` : `${name}-*.webp`;
}

const filesOf = (name: string) =>
  (name.includes('*') ? [true, false] : [true]).map((dark) => ({ dark, file: new File(openFolder(), name.replace('*', dark ? 'dark' : 'light')) }));

/** Those asked for since the app started, and those known to be drawn. */
const asked = new Set<string>();
const there = new Set<string>();

function isThere(name: string): boolean {
  asked.add(name);
  if (!there.has(name) && filesOf(name).every(({ file }) => file.exists)) there.add(name);
  return there.has(name);
}

/** Tells a picture as the phone's told of it. Another one each time, as a component remembers what it made with this one. */
const teller = () => (shown: Shown, accent: AccentId): Drawn => {
  const name = nameOf(shown, accent);
  return { name: isThere(name) ? name : '', from: startOf(shown) };
};

function planOf(shown: Exclude<Shown, { of: 'bar' | 'day' }>, dark: boolean, accent: AccentId): Pick<Plan, 'effect' | 'uniforms' | 'sides' | 'size' | 'area'> {
  const tint = tintOf(accent);
  const where = (name: string) => [0, 1, 2, 3].map((i) => `${name}-${i}`);
  const side = dark ? people.dark : people.light;
  if (shown.of === 'stand')
    return {
      effect: plain,
      uniforms: { ...tint, lift: dark && !shown.lit ? LIFT : 1 },
      sides: [{ side, names: [shown.lit ? 'body-1' : 'body-0'] }],
      size: { width: 264, height: 832 },
    };
  if (shown.of === 'seat')
    return {
      effect: lit,
      uniforms: { ...tint, ...glowParts(shown.glow), lift: dark ? LIFT : 1 },
      sides: [
        { side: dark ? tabs.dark : tabs.light, names: ['day-off-0', 'day-off-1'] },
        { side: masks, names: where('seat') },
      ],
      size: { width: 560, height: 1004 },
      area: SEAT,
    };
  const name = `week-${shown.behind ? 'back' : 'front'}`;
  const sides = [
    { side, names: [`${name}-0`, `${name}-1`] },
    { side: people.mask, names: where(`${name}-where`) },
  ];
  if (shown.of === 'grey')
    return { effect: grey, uniforms: glowParts(shown.glow), sides, size: { width: 228, height: 240 }, area: HEAD };
  return {
    effect: lit,
    uniforms: { ...tint, ...glowParts(shown.glow), lift: 1 },
    sides,
    size: { width: 620, height: 1800 },
    area: BODY,
  };
}

/** One of these as it's drawn for the dark, for a larger picture to have in it. */
async function inDark(shown: Shown, accent: AccentId): Promise<SkImage> {
  const name = nameOf(shown, accent);
  const [{ file }] = filesOf(name);
  if (!isThere(name) && !file.exists) await draw(shown, true, accent, file);
  const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(file.bytesSync()));
  if (!image) throw new Error(`Could not read ${file.name}`);
  return image;
}

/** Whole or not at all, as the phone may read it at any time. */
async function draw(shown: Shown | Note, dark: boolean, accent: AccentId, file: File): Promise<void> {
  const part = new File(file.parentDirectory, `${file.name}.part`);
  if (shown.of === 'lifts' || shown.of === 'number') {
    const note = await drawNote(shown, accent, (each) => inDark(each, accent));
    part.writeSync(note.encodeToBytes(ImageFormat.JPEG, 92));
  } else if (shown.of === 'bar' || shown.of === 'day') {
    const [what, width, height] =
      shown.of === 'bar' ? ([shown.load, 504, 381] as const) : ([{ day: shown.plate, lit: shown.today, dark }, 132, 132] as const);
    const still = new File(await barStill.later(what, barLookOf(accent), width, height));
    if (part.exists) part.delete();
    still.copySync(part);
  } else {
    const plan = planOf(shown, dark, accent);
    part.writeSync(await drawn(plan, await read(plan), 90));
  }
  part.moveSync(file, { overwrite: true });
}

/** Changed when a picture would come out another way than those already kept. */
const VERSION = 4;
/** Past so many files, those no one has asked for since the app started go. */
const MOST = 120;

let queue: Promise<unknown> = Promise.resolve();

/**
 * Draws those there aren't yet, one at a time with a pause between, so that nothing on screen waits for them, and for
 * as long as they're `wanted`. One that fails holds up none of the others, and is told of at the end.
 */
async function drawAll(all: (Shown | Note)[], accent: AccentId, wanted = () => true): Promise<void> {
  const failed: unknown[] = [];
  for (const shown of all) {
    const name = nameOf(shown, accent);
    if (isThere(name)) continue;
    try {
      for (const { dark, file } of filesOf(name)) {
        if (file.exists) continue;
        await pause();
        await atRest();
        // Another colour was chosen meanwhile, or another workout.
        if (!wanted()) return;
        // A phone keeps what draws them for the app in front.
        if (AppState.currentState === 'background') throw new Error('The app is in the background');
        await draw(shown, dark, accent, file);
      }
    } catch (error) {
      failed.push(error);
    }
  }
  const files = openFolder().list().filter((file): file is File => file instanceof File);
  if (files.length > MOST) for (const file of files) if (!asked.has(file.name.replace(/-(dark|light)\./, '-*.'))) file.delete();
  if (failed.length > 0) throw failed[0];
}

/** A notification's picture as a file, drawn if there isn't one yet. */
export async function noteFile(note: Note, accent: AccentId): Promise<File> {
  const drawing = queue.then(() => drawAll([note], accent));
  queue = drawing.catch(() => {});
  await drawing;
  return filesOf(nameOf(note, accent))[0].file;
}

/**
 * The same, for a component, and what tells each of them: another one once all of them are drawn. Without one there's
 * still all the words say; one that fails, as they do in an app that's put away, is tried again once it's back in front.
 */
export function usePictures(wanted: Shown[], accent: AccentId | undefined) {
  const [drawnOf, again] = useReducer(teller, undefined, teller);
  const key = JSON.stringify(wanted);
  useEffect(() => {
    if (!accent) return;
    const pictures = JSON.parse(key) as Shown[];
    let current = true;
    const ask = () => {
      if (pictures.every((shown) => isThere(nameOf(shown, accent)))) return;
      queue = queue
        .then(() => drawAll(pictures, accent, () => current))
        .catch((error) => console.warn('Could not draw a picture for outside the app', error))
        .then(() => current && again());
    };
    ask();
    const front = AppState.addEventListener('change', (state) => state === 'active' && ask());
    return () => {
      current = false;
      front.remove();
    };
  }, [key, accent]);
  return drawnOf;
}
