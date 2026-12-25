import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { readModel } from '@/components/body/body-model';
import { STAGE } from '@/lib/one/camera';
import { loaded, reload, slideTime, type Slide } from '@/lib/one/iron';
import { nextJob, spare, type Job, type Order, type Progress } from '@/lib/one/orders';
import { BLEED } from '@/lib/one/scenes';
import { numberOf } from '@/lib/one/shots';
import { skylineOf, type Skyline } from '@/lib/one/skyline';
import { systemFont } from '@/lib/system-font';

import type { Picture } from '../pictures';
import { LABELS, shootOf, type Area, type Shoot } from './shoot';
import { createStudio, PASSES, SHARP, type Ink, type Studio } from './studio';

/**
 * Where One at a Time's pictures of the lifter are drawn on the phone, while it's open: a few passes in each frame, so
 * nothing on the screen waits for them. They're kept as Skia's pictures, which the scenes show.
 */

/** The first picture of an order has this many passes, and is seen while it gets the rest. */
const QUICK = 16;
/** The rep is this many pictures, only ever seen moving: fewer passes, and fewer pixels to a point. */
const FRAMES = 12;
const REP = { passes: 10, sharp: 1.25 };
/** A picture of plates on the move. */
const MOVING = 7;
/** How long to draw at a time, in ms, and how much longer than that to leave the phone alone. */
const EASY = { busy: 7, leave: 1.8 };
/** The same for a picture that's being waited for. */
const RUSH = { busy: 12, leave: 1.1 };
/**
 * What takes a phone longer than this, in ms, it goes without: the whole rep, one pass, and a picture of moving plates,
 * if several in a row do.
 */
const PATIENCE = { rep: 6000, pass: 80, moving: 70, row: 4 };
/** What's only for later waits this long, in ms, after the scene changes. */
const SETTLES = 900;
/** So many pictures no one asks for are kept. */
const SPARE = 2;

/** Part of a picture: what it fills on the stage, and where the whole of the picture lies for that. */
export type Part = { clip: Area; on: Area };
/** What there is of an order. Each picture has two parts: what's in front of the number, and under it what's behind. */
export type Prints = {
  still: SkImage;
  /** It's had all its passes. */
  whole: boolean;
  /** The rep from there to the far end of it, or null until all of it is drawn. */
  rep: Picture[] | null;
  near: Part;
  far: Part;
  skyline: Skyline;
  barbell: Shoot['barbell'];
};
/** The plates on a scene's bar, some maybe on their way since `began`. */
export type OnBar = { slides: Slide[]; began: number };
type Move = { order: Order; bar: OnBar; show: (image: SkImage) => void; done: () => void };
/** `warm` once it has drawn something: the first time takes a phone far longer. */
type Room = { gl: ExpoWebGLRenderingContext; studio: Studio; warm: boolean };
/** What's being drawn: each step gives how long the phone should be left alone after it, in ms. */
type Steps = Generator<number, void>;

/** By the orders' keys, the oldest first. */
const prints = new Map<string, Prints>();
const listeners = new Set<() => void>();
let orders: Order[] = [];
let move: Move | null = null;
let room: Room | null = null;
let opening = false;
/** Whether this phone manages the pictures at all, their reps, and plates on the move. */
const can = { draw: true, rep: true, move: true };
let failures = 0;
let doing: { what: Job | Move; steps: Steps } | null = null;
let frame = 0;
/** The phone is left to the rest of the app until then; and what's for later waits for the scene to have changed. */
let freeAt = 0;
let settledAt = 0;

const tell = () => listeners.forEach((listener) => listener());
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
const active = () => AppState.currentState === 'active';

// ---- The finished pictures

/** Frees pictures, once nothing can still be showing them. */
const free = (images: SkImage[], after = 3000) => setTimeout(() => images.forEach((image) => image.dispose()), after);
const imagesOf = ({ still, rep }: Prints) => [still, ...(rep ?? []).map(({ image }) => image)];

function keep(key: string, next: Prints) {
  const before = prints.get(key);
  if (before && before.still !== next.still) free([before.still]);
  prints.delete(key);
  prints.set(key, next);
  for (const old of spare([...prints.keys()], orders, SPARE)) {
    free(imagesOf(prints.get(old)!));
    prints.delete(old);
  }
  tell();
}

/** Lets every rep go. */
const freeReps = () =>
  prints.forEach((own, key) => {
    if (!own.rep) return;
    free(own.rep.map(({ image }) => image));
    prints.set(key, { ...own, rep: null });
  });

function progress(key: string): Progress {
  const own = prints.get(key);
  return !own ? 'none' : own.rep ? 'rep' : own.whole ? 'still' : 'quick';
}

/** Whether there's nothing on a picture, going by one pixel in a thousand: a phone that has lost its drawing gives that back. */
function empty(pixels: Uint8Array) {
  for (let i = 3; i < pixels.length; i += 4 * 997) if (pixels[i] > 0) return false;
  return true;
}

function imageOf(pixels: Uint8Array<ArrayBuffer>, width: number): SkImage {
  if (empty(pixels)) throw new Error('an empty picture');
  const data = Skia.Data.fromBytes(pixels);
  const height = pixels.length / 4 / width;
  const info = { width, height, alphaType: AlphaType.Premul, colorType: ColorType.RGBA_8888 };
  const image = Skia.Image.MakeImage(info, data, width * 4);
  data.dispose();
  if (!image) throw new Error("a picture Skia can't use");
  return image;
}

/** Where a picture's two parts go. */
function partsOf({ near, far }: Shoot['rows']): Pick<Prints, 'near' | 'far'> {
  const [front, back] = [near.foot - near.top, far.foot - far.top];
  const across = { x: -BLEED, width: STAGE.width + 2 * BLEED };
  // Half a pixel in from their edges, where the other one starts.
  const edge = 0.5 / REP.sharp;
  const part = (top: number, height: number, before: number): Part => ({
    clip: { ...across, y: top + edge, height: height - 2 * edge },
    on: { ...across, y: top - before, height: front + back },
  });
  return { near: part(near.top, front, 0), far: part(far.top, back, front) };
}

// ---- Drawing them

const shoots = new Map<string, Shoot>();
/** An exercise's shoot, made once while it's in use. */
function shootFor({ exercise }: Order): Shoot {
  let shoot = shoots.get(exercise.name);
  if (!shoot) {
    shoot = shootOf(exercise)!;
    if (shoots.size > 3) shoots.clear();
    shoots.set(exercise.name, shoot);
  }
  return shoot;
}

function* draw({ order, kind }: Job, own: Room): Steps {
  const { gl, studio } = own;
  const { key, dark } = order;
  const shoot = shootFor(order);
  yield 0;
  if (shoot.barbell) shoot.load(loaded(order.plates, order.unit), order.unit);
  shoot.pose(shoot.rest);
  yield 0;
  studio.show(shoot, dark);
  gl.endFrameEXP();
  yield 0;

  /** How long a pass takes, once it's known. */
  let pace = 0;
  /** So many passes, as many at a time as there's room for. The first ones are waited for, to time them. */
  function* passes(from: number, to: number, ready?: (n: number) => void): Steps {
    for (let n = from; n < to; ) {
      const { busy, leave } = !prints.has(key) && orders[0]?.key === key ? RUSH : EASY;
      const some = Math.min(to - n, pace ? Math.max(1, Math.floor(busy / pace)) : own.warm ? 2 : 1);
      const began = performance.now();
      for (const end = n + some; n < end; n++) {
        ready?.(n);
        studio.pass(n);
      }
      if (pace) {
        gl.endFrameEXP();
        yield some * pace * leave;
        continue;
      }
      studio.wait();
      const each = (performance.now() - began) / some;
      if (own.warm) {
        if (each > PATIENCE.pass) throw new Error(`${Math.round(each)} ms a pass`);
        pace = Math.max(0.1, each);
      }
      own.warm = true;
      yield some * each * (leave - 1);
    }
  }
  /** The picture of so many passes: its pixels, and how many across. */
  function* printed(n: number): Generator<number, [Uint8Array<ArrayBuffer>, number]> {
    const width = studio.print(n);
    gl.endFrameEXP();
    yield pace * 2;
    return [studio.read(), width];
  }

  if (kind === 'still') {
    studio.start(SHARP, dark);
    studio.posed();
    const { rows, barbell } = shoot;
    /** What's drawn so far, for the scenes. */
    function* shown(n: number): Steps {
      const [pixels, width] = yield* printed(n);
      const skyline = skylineOf({ pixels, width, ...rows, sharp: SHARP }, numberOf(order.exercise.name).foot, dark);
      keep(key, { still: imageOf(pixels, width), whole: n === PASSES, rep: null, ...partsOf(rows), skyline, barbell });
    }
    let n = 0;
    if (!prints.has(key)) {
      yield* passes(0, (n = QUICK));
      yield* shown(QUICK);
      yield 0;
    }
    yield* passes(n, PASSES);
    yield* shown(PASSES);
    return;
  }

  // Only one rep is kept: no scene is still showing another by now.
  freeReps();
  const rep: Picture[] = [];
  try {
    for (let i = 1; i <= FRAMES; i++) {
      studio.start(REP.sharp, dark);
      yield* passes(0, REP.passes, (n) => {
        // Each pass is another moment of its share of the rep, so it's as blurred as it's quick.
        const moment = Math.min(1, (i - 0.5 + ((n * 0.618034 + 0.3) % 1)) / FRAMES);
        shoot.pose(shoot.rest + (shoot.away - shoot.rest) * moment);
        studio.posed();
      });
      if (i === 1 && pace * REP.passes * FRAMES > PATIENCE.rep) {
        can.rep = false;
        return;
      }
      const image = imageOf(...(yield* printed(REP.passes)));
      const box = { x: 0, y: 0, width: image.width(), height: image.height() };
      rep.push({ image, from: box, to: box });
      yield 0;
    }
    const still = prints.get(key);
    if (still) keep(key, { ...still, rep: rep.splice(0) });
  } finally {
    // Given up halfway.
    free(rep.map(({ image }) => image));
  }
}

/** The plates' way on and off the bar, drawn as it happens: the area they move in, a picture for every frame. */
function* moved({ order, bar, show, done }: Move, { gl, studio }: Room): Steps {
  const shoot = shootFor(order);
  if (shoot.barbell) {
    const { area } = shoot.barbell;
    bar.slides = reload(bar.slides, performance.now() - bar.began, order.plates, order.unit);
    bar.began = performance.now();
    shoot.load(bar.slides, order.unit);
    shoot.pose(shoot.rest);
    studio.show(shoot, order.dark);
    const lasts = slideTime(bar.slides);
    let last: SkImage | null = null;
    let slow = 0;
    for (let t = 0; t < lasts && can.move; ) {
      const began = performance.now();
      t = began - bar.began;
      shoot.pose(shoot.rest, t);
      studio.start(SHARP, order.dark, area);
      studio.posed();
      for (let n = 0; n < MOVING; n++) studio.pass(n);
      const width = studio.print(MOVING);
      gl.endFrameEXP();
      yield 0;
      const image = imageOf(studio.read(), width);
      show(image);
      // The last one is the scene's to keep, till its new picture is there.
      if (last) free([last], 600);
      last = image;
      slow = performance.now() - began > PATIENCE.moving ? slow + 1 : 0;
      can.move = slow < PATIENCE.row;
    }
    bar.slides = loaded(order.plates, order.unit);
  }
  move = null;
  done();
}

function step() {
  frame = 0;
  if (!room) return;
  // iOS draws nothing for an app that isn't in front, and a wait for it to would hold everything up.
  if (active() && performance.now() >= freeAt) {
    const next = move ?? nextJob(orders, progress, can.rep);
    if (doing && !same(doing.what, next)) giveUp();
    if (!next) return;
    const now = next === move || (next.order === orders[0] && progress(next.order.key) === 'none');
    if (now || performance.now() >= settledAt) {
      doing ??= { what: next, steps: 'kind' in next ? draw(next, room) : moved(next, room) };
      try {
        const { done, value } = doing.steps.next();
        if (done) doing = null;
        freeAt = performance.now() + (value ?? 0);
      } catch (error) {
        fail(error);
        return;
      }
    }
  }
  frame = requestAnimationFrame(step);
}
function same(a: Job | Move, b: Job | Move | null) {
  if (!b || !('kind' in a) || !('kind' in b)) return a === b;
  return a.kind === b.kind && a.order.key === b.order.key;
}
function go() {
  if (room && !frame) frame = requestAnimationFrame(step);
}
function pause() {
  cancelAnimationFrame(frame);
  frame = 0;
}
function giveUp() {
  doing?.steps.return();
  doing = null;
}

// ---- Opening and closing

/** The plates' numbers, white on nothing, in the phone's own type. */
function printInk(): Ink {
  const [wide, high, across] = [256, 128, 4];
  const [width, height] = [wide * across, high * Math.ceil(LABELS.length / across)];
  const surface = Skia.Surface.Make(width, height)!;
  const font = systemFont(100, '700');
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color('#FFFFFF'));
  LABELS.forEach((label, i) => {
    const box = font.measureText(label);
    const [x, y] = [((i % across) + 0.5) * wide, (Math.floor(i / across) + 0.5) * high];
    surface.getCanvas().drawText(label, x - box.x - box.width / 2, y - box.y - box.height / 2, paint, font);
  });
  surface.flush();
  const info = { width, height, alphaType: AlphaType.Unpremul, colorType: ColorType.RGBA_8888 };
  const pixels = surface.makeImageSnapshot().readPixels(0, 0, info) as Uint8Array;
  return { pixels, width, height, labels: LABELS, across };
}

const inFront = () =>
  new Promise<void>((resolve) => {
    if (active()) return resolve();
    const listening = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      listening.remove();
      resolve();
    });
  });

/** A simulator without a graphics chip takes seconds for each pass. */
const NO_CHIP = /software|swiftshader|llvmpipe/i;

async function open() {
  if (room || opening || !can.draw) return;
  opening = true;
  let gl: ExpoWebGLRenderingContext | null = null;
  try {
    const [made, model] = await Promise.all([GLView.createContextAsync(), readModel()]);
    gl = made;
    await inFront();
    if (NO_CHIP.test(String(gl.getParameter(gl.RENDERER)))) {
      // Not worth a second try.
      failures = 1;
      throw new Error('no graphics chip');
    }
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    const studio = createStudio(gl, model, printInk());
    gl.endFrameEXP();
    // Its shaders are made meanwhile, off this thread.
    await new Promise((resolve) => setTimeout(resolve, 120));
    await inFront();
    const problem = studio.ready();
    if (problem) throw new Error(problem);
    room = { gl, studio, warm: false };
    opening = false;
    // The page may have been closed by now.
    if (orders.length > 0) go();
    else stop();
  } catch (error) {
    opening = false;
    if (gl) shut(gl);
    fail(error);
  }
}

/** Once the app is in front: iOS ends an app that draws, or clears up after drawing, behind another. */
const shut = (gl: ExpoWebGLRenderingContext) => inFront().then(() => GLView.destroyContextAsync(gl));

function stop() {
  pause();
  giveUp();
  if (room) shut(room.gl);
  room = null;
}

/** Tried once more from the start, and after that the exercises show the standing body. */
function fail(error: unknown) {
  if (__DEV__) console.warn("One at a Time couldn't draw a picture:", error);
  failures += 1;
  can.draw = failures < 2;
  stop();
  move?.done();
  move = null;
  if (can.draw) open();
  else tell();
}

/** Only the picture that was up last is kept, for the page to open with. */
function close() {
  const last = orders[0]?.key;
  orders = [];
  move = null;
  stop();
  freeReps();
  prints.forEach((own, key) => {
    if (key === last) return;
    free([own.still]);
    prints.delete(key);
  });
}

// ---- For the page and its scenes

/**
 * Draws these for as long as the page is open, given in the order they'll be seen. `scene` is what's on the stage: while
 * it changes, only what it needs is drawn. With `paused`, nothing is. False once this phone turns out not to manage it.
 */
export function useDarkroom(next: Order[], scene: string, paused: boolean): boolean {
  const asked = next.map(({ key }) => key).join('\n');
  const ask = useEffectEvent(() => {
    orders = next;
    if (next.length === 0) return;
    open();
    go();
  });
  useEffect(() => {
    if (paused) pause();
    else ask();
  }, [asked, paused]);
  useEffect(() => {
    settledAt = performance.now() + SETTLES;
  }, [scene]);
  useEffect(() => close, []);
  return useSyncExternalStore(subscribe, () => can.draw);
}

/** What there is of an order so far. */
export const usePrints = (order: Order | null): Prints | null =>
  useSyncExternalStore(subscribe, () => (order && prints.get(order.key)) ?? null);

/**
 * Has the plates of an order slide onto the bar of the scene that's on the stage, and the others off it. `show` is given
 * each picture of its near sleeve, and `done` is called once they're where they go, or at once where they can't be seen
 * to move. Returns what calls it off.
 */
export function movePlates(next: Move): () => void {
  if (!room || !can.move) {
    next.bar.slides = loaded(next.order.plates, next.order.unit);
    next.done();
    return () => {};
  }
  move = next;
  go();
  return () => {
    if (move === next) move = null;
  };
}
