import {
  Canvas,
  createPicture,
  Group,
  Picture as Drawing,
  Rect,
  Shader,
  Skia,
  TileMode,
  type SkImage,
  type SkPaint,
  type SkPicture,
} from '@shopify/react-native-skia';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Away, Glides, useGliding } from '@/components/glide/glide';
import { glowParts, Layer, LIT, make, TINT_AT } from '@/components/one/body';
import { drawFigure } from '@/components/one/number';
import { usePaper } from '@/components/one/paper';
import { letGo, type, unpack, type Picture } from '@/components/one/pictures';
import { fadeTo, useBeat } from '@/components/one/scene';
import type { AccentId } from '@/constants/accents';
import { mix } from '@/lib/glide';
import { STAGE } from '@/lib/one/camera';
import { recolored, tintOf } from '@/lib/one/recolor';
import type { Fit } from '@/lib/one/scenes';
import { useSeconds } from '@/lib/one/use-seconds';
import { clockOf, FIGURES, lettersOf, totalOf } from '@/lib/tabs/letters';
import type { Air, Big, Lit, Near } from '@/lib/tabs/near';
import { formatDuration } from '@/lib/units';

import * as art from './close-art';
import { bearing, drawCloser, wideCloser } from './lettering';
import { EDGE } from './parts';
import { seen } from './seen';

/** The body, each muscle in as much of its light as it has, past 1 too. It comes in from the page and goes out to it. */
const near = make(`uniform shader plain;
uniform shader lit;
uniform float3 air;
uniform float most;
uniform float4 across;
uniform float4 down;${LIT}${TINT_AT}
half4 main(float2 p) {
  half4 c = plain.eval(p);
  float3 light = float3(lit.eval(p).rgb - c.rgb) * min(glowAt(p), most);
  c.rgb = half3(clamp(float3(c.rgb) * air + light, 0.0, float(c.a)));
  float2 comes = clamp(float2((p.x - across.x) / (across.y - across.x), (p.y - down.x) / (down.y - down.x)), 0.0, 1.0);
  float2 goes = clamp(float2((across.w - p.x) / (across.w - across.z), (down.w - p.y) / (down.w - down.z)), 0.0, 1.0);
  comes.y *= comes.y * (3.0 - 2.0 * comes.y);
  return tinted(c) * half(comes.x * comes.y * goes.x * goes.y);
}`);

/** Where a picture comes in and goes out, from its own corner. By day it's gone sooner, clear of the dark letters. */
const ACROSS = [8, 179];
const DOWN = { dark: [0, 78, 269, 414], light: [0, 78, 168, 336] };
/** The legs end before the page does; everything else runs on past it. */
const ENDS: Partial<Record<Near, readonly [number, number]>> = { legs: [324, 343] };
const PAST = [STAGE.width, STAGE.width + 1] as const;
/** Where it goes out on the stage once it's away from the screen's side, which cuts it. */
const AWAY = [STAGE.width - 110, STAGE.width] as const;

/** What the light round the muscles does to the picture. */
const airs: Record<'dark' | 'light', Record<Air, readonly number[]>> = {
  dark: { plain: [1, 1, 1], dim: [0.74, 0.74, 0.74], cold: [0.57, 0.68, 0.92] },
  light: { plain: [1, 1, 1], dim: [1, 1, 1], cold: [0.94, 0.965, 1] },
};
/** By day a line is ink, and can't be more than all there. */
const MOST = { dark: 2, light: 1 };
/** How bright a blend's dark colour ends in the lines, and its bright one begins: by day they're on a light page. */
const PARTS = { dark: [0.1, 0.55], light: [0.3, 0.8] };

const out = Easing.out(Easing.quad);
const IN = { wait: 0, ms: 420 };
const OUT = { wait: 0, ms: 220 };
/** The lines come up when they're first seen, and as sets are done. */
const RISES = 700;
const CHANGES = 900;
/** How far the body stays behind as the page goes, and where it's gone out. */
const LAG = 0.36;
const GONE = 520;

/** The letters go down this far with their page. */
export const LOWER = 24;

type Props = {
  lit: Lit;
  big: Big;
  dark: boolean;
  accent: AccentId;
  fit: Fit;
  /** Where the letters' foot is on the page. */
  foot: number;
  /** It's looked at, so a clock counts and the light can change. */
  inView: boolean;
  /** It takes the place of the same picture, so it's there at once. */
  there?: boolean;
  /** How far the page is scrolled. */
  scrolled?: SharedValue<number>;
};

/** One part of the body, near, its muscles in lines of light, and the day in giant letters at its foot. */
export function CloseUp({ lit, big, dark, accent, fit, foot, inView, there = false, scrolled }: Props) {
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const top = useSharedValue(0);
  const y = scrolled ?? top;
  const behind = useAnimatedStyle(() => {
    const by = Math.max(0, y.get());
    return { ...seen(1 - by / GONE), transform: [{ translateY: still ? 0 : by * LAG }] };
  });
  return (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, behind]}>
        <Glides as="body" look={{ of: 'body', lit, dark, accent, fit }} style={StyleSheet.absoluteFill}>
          <Turns name={`${lit.near} ${dark}`} of={{ lit, dark }} there={there}>
            {(of, turn) => <Body {...of} {...turn} accent={accent} fit={fit} inView={inView} />}
          </Turns>
        </Glides>
      </Animated.View>
      <Away by={LOWER} pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Glides as={gliding[big.kind]} look={{ of: 'letters', big, dark, accent, k: fit.k, foot }} style={StyleSheet.absoluteFill}>
          <Turns name={`${JSON.stringify(big)} ${dark}`} of={{ big, dark, foot }} there={there}>
            {(of, turn) => <Letters {...of} {...turn} accent={accent} k={fit.k} width={width} inView={inView} />}
          </Turns>
        </Glides>
      </Away>
    </>
  );
}

/** What the giant letters are on a workout's own page. A day off isn't on one. */
const gliding: Record<Big['kind'], string | null> = { name: 'name', clock: 'clock', total: 'total', rest: null };

/** What one of the things that take turns is told: that it's the newest, that it's the first and comes out of the dark, and how to say it's ready. */
type Told = { newest: boolean; rises: boolean; onReady: () => void };
type Turn<T> = { id: number; name: string; key: string; of: T };

/** Shows one thing at a time. By another name it's another one, which dissolves in over the one before once it's ready. */
function Turns<T>({ name, of, there, children }: { name: string; of: T; there: boolean; children: (of: T, told: Told) => ReactNode }) {
  const key = JSON.stringify(of);
  const [turns, setTurns] = useState<Turn<T>[]>([{ id: 0, name, key, of }]);
  const [ready, setReady] = useState(-1);
  const newest = turns[turns.length - 1];
  if (newest.name !== name) setTurns([...turns, { id: newest.id + 1, name, key, of }]);
  else if (newest.key !== key) setTurns([...turns.slice(0, -1), { ...newest, key, of }]);
  return turns.map(({ id, of }) => (
    <Dissolving
      key={id}
      there={there && id === 0}
      shown={ready === id}
      over={ready > id}
      onGone={() => setTurns((now) => now.filter((turn) => turn.id !== id))}>
      {children(of, { newest: id === newest.id, rises: !there && id === 0, onReady: () => setReady((was) => Math.max(was, id)) })}
    </Dissolving>
  ));
}

type DissolvingProps = { there: boolean; shown: boolean; over: boolean; onGone: () => void; children: ReactNode };

function Dissolving({ there, shown, over, onGone, children }: DissolvingProps) {
  const light = useSharedValue(there ? 1 : 0);
  const gone = useEffectEvent(onGone);
  useEffect(() => {
    if (shown) light.set(fadeTo(1, IN, out));
    if (!over) return;
    light.set(fadeTo(0, OUT, out));
    const timer = setTimeout(() => gone(), OUT.ms + 40);
    return () => clearTimeout(timer);
  }, [shown, over, light]);
  const fade = useAnimatedStyle(() => seen(light.get()));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fade]}>
      {children}
    </Animated.View>
  );
}

type BodyProps = Partial<Told> & {
  lit: Lit;
  dark: boolean;
  accent: AccentId;
  fit: Fit;
  inView?: boolean;
  /** How much more of their light the muscles show, for a moment. */
  flare?: SharedValue<number>;
  /** How far it's gone at the screen's right, which it runs on past where it's at home: 1 once it's away from there. */
  ends?: SharedValue<number>;
};

/** One part of the body as it's lit, on the page's own colour. */
export function Body({ lit, dark, accent, fit: { k, x, y }, inView = true, newest = true, rises = false, onReady, flare, ends }: BodyProps) {
  const pictures = useBody(lit.near, dark, onReady);
  const light = useLight(lit, dark, { ready: pictures !== null, rises, inView: inView && newest });
  const beat = useBeat();
  const side = dark ? 'dark' : 'light';
  const on = sideOf(dark)[`${lit.near}-0`];
  const [goes, gone] = ENDS[lit.near] ?? PAST;
  const same = {
    ...tintOf(accent),
    most: MOST[side],
    parts: PARTS[side],
    across: [...ACROSS, goes, gone].map((x) => on.x + x),
    down: DOWN[side].map((y) => on.y + y),
  };
  const uniforms = useDerivedValue(() => {
    beat.get();
    const row = light.get();
    const by = 1 + (flare?.get() ?? 0);
    const [comes, there, goes, gone] = same.across;
    const away = ends?.get() ?? 0;
    return {
      ...same,
      ...glowParts(by === 1 ? row : row.map((v) => v * by)),
      air: row.slice(12, 15),
      across: [comes, there, mix(goes, AWAY[0], away), mix(gone, AWAY[1], away)],
    };
  });
  if (!pictures) return null;
  // On whole points, so its pixels are the screen's.
  const [left, top] = [Math.floor(x + (on.x + ACROSS[0]) * k), Math.floor(y + on.y * k)];
  return (
    <Canvas colorSpace="srgb" style={[styles.canvas, { left, top, height: Math.ceil(on.height * k) + 1 }]}>
      <Group transform={[{ translateX: x - left }, { translateY: y - top }, { scale: k }]}>
        <Rect {...box(on)}>
          <Shader source={near} uniforms={uniforms}>
            {pictures.map((image, i) => (
              <Layer key={i} image={image} on={box(on)} />
            ))}
          </Shader>
        </Rect>
      </Group>
    </Canvas>
  );
}

const sideOf = (dark: boolean) => (dark ? art.dark : art.light);
const box = ({ x, y, width, height }: Picture['to']) => ({ x, y, width, height });

/** The middle of a part of the body on the page, which it comes nearer about. */
export function middleOf(near: Near, dark: boolean, { k, x, y }: Fit) {
  const on = sideOf(dark)[`${near}-0`];
  return { x: x + (on.x + on.width / 2) * k, y: y + (on.y + on.height * 0.42) * k };
}

type Unpacked = { users: number; images: SkImage[] | null; loading: Promise<SkImage[]> };
/** The views that are shown, by name. They're large, so each is unpacked once however many show it, and goes with the last. */
const views = new Map<string, Unpacked>();

const keyOf = (near: Near, dark: boolean) => `${near} ${dark}`;
/** Whether a view's pictures are there to be shown at once. */
export const isShown = (near: Near, dark: boolean) => !!views.get(keyOf(near, dark))?.images;

/** A view's pictures: without a muscle lit, with all of them, and where each is. */
function take(near: Near, dark: boolean): Unpacked {
  const key = keyOf(near, dark);
  const had = views.get(key);
  if (had) {
    had.users++;
    return had;
  }
  const side = sideOf(dark);
  const needs = [side[`${near}-0`], side[`${near}-1`], ...([0, 1, 2, 3] as const).map((i) => art.mask[`${near}-${i}`])];
  const view: Unpacked = {
    users: 1,
    images: null,
    loading: Promise.all(needs.map(({ source }) => unpack(source))).then((images) => (view.images = images)),
  };
  views.set(key, view);
  return view;
}

function drop(near: Near, dark: boolean, view: Unpacked) {
  view.users--;
  // Once the canvas that shows them is gone too.
  setTimeout(() => {
    if (view.users > 0 || views.get(keyOf(near, dark)) !== view) return;
    views.delete(keyOf(near, dark));
    view.loading.then(letGo, () => {});
  }, 1000);
}

/** What's chosen stays chosen this long before its view is unpacked, which takes a few frames. */
const CHOSEN = 900;

/** Has the view that may be wanted next unpacked by then. */
export function useAtHand(near: Near | null) {
  const { dark } = usePaper();
  useEffect(() => {
    if (!near) return;
    let view: Unpacked | undefined;
    const timer = setTimeout(() => {
      view = take(near, dark);
      // Whoever shows it says so.
      view.loading.catch(() => {});
    }, CHOSEN);
    return () => {
      clearTimeout(timer);
      if (view) drop(near, dark, view);
    };
  }, [near, dark]);
}

/** A view's pictures, at once if they're shown already. */
function useBody(near: Near, dark: boolean, onReady?: () => void): SkImage[] | null {
  const [pictures, setPictures] = useState(() => views.get(keyOf(near, dark))?.images ?? null);
  const ready = useEffectEvent(() => onReady?.());
  useEffect(() => {
    let wanted = true;
    const view = take(near, dark);
    view.loading.then(
      (images) => {
        if (!wanted) return;
        setPictures(images);
        ready();
      },
      // Without them there are still the letters.
      () => wanted && ready(),
    );
    return () => {
      wanted = false;
      drop(near, dark, view);
    };
  }, [near, dark]);
  return pictures;
}

/**
 * Each muscle's light and then the air's, as one row of numbers that goes from one to the next. Sets are done on the
 * workout's own page, over this one, so it waits for them to light up in sight. What a workout's start put out isn't seen going.
 */
function useLight(
  { glow, air }: Lit,
  dark: boolean,
  { ready, rises, inView }: { ready: boolean; rises: boolean; inView: boolean },
): SharedValue<number[]> {
  const still = useReducedMotion();
  const to = [...glow.map((v) => Math.round(v * 100) / 100), ...airs[dark ? 'dark' : 'light'][air]];
  const key = to.join();
  const row = useSharedValue(rises && !still ? to.map((v, i) => (i < glow.length ? 0 : v)) : to);
  const last = useRef({ key: rises ? '' : key, air });
  const turn = useEffectEvent(() => {
    const was = last.current;
    const lights = row.get().some((v, i) => i < glow.length && to[i] > v);
    if (!ready || was.key === key || (!inView && was.air === air && lights)) return;
    row.set(still || !inView ? to : withTiming(to, { duration: was.key ? CHANGES : RISES, easing: Easing.out(Easing.cubic) }));
    last.current = { key, air };
  });
  useEffect(() => turn(), [key, ready, inView]);
  return row;
}

/** The letters' light: from one colour to the other, so far through it, across the page or down them. A clock's is the accent's. */
type Ink = readonly [from: string, at: number, to: string, at: number];
const inks: Record<Big['kind'], { down: boolean; dark: Ink; light: Ink }> = {
  name: { down: false, dark: ['#FFFFFF', 0.4, '#A6A6AE', 1.04], light: ['#131316', 0.46, '#5C5C66', 1.1] },
  total: { down: false, dark: ['#FFFFFF', 0.4, '#A6A6AE', 1.04], light: ['#131316', 0.46, '#5C5C66', 1.1] },
  rest: { down: true, dark: ['#E6EAF2', 0.24, '#9AA2B4', 1.03], light: ['#2B2D33', 0.24, '#5A5D66', 1.03] },
  clock: { down: true, dark: ['#FFE9EE', 0.33, '#FF8FA8', 1.17], light: ['#5B0F28', 0.33, '#D8284F', 1.17] },
};
/** Across the page it goes a little downwards. */
const SLANT = { x: 0.97, y: 0.242 };
/** How tall a capital is, and how far letters reach over their foot and under it, as shares of their size. */
export const CAP = 0.705;
const UP = 1.05;
export const UNDER = 0.4;

/** The light on letters from `top` to `foot`, on a page so wide. */
export function lightOn(kind: Big['kind'], dark: boolean, top: number, foot: number, width: number, accent?: AccentId) {
  const { down, ...sides } = inks[kind];
  const [from, begins, to, ends] = sides[dark ? 'dark' : 'light'];
  const middle = { x: width / 2, y: (top + foot) / 2 };
  const long = width * SLANT.x + (foot - top) * SLANT.y;
  const at = (share: number) =>
    down
      ? { x: 0, y: top + (foot - top) * share }
      : { x: middle.x + (share - 0.5) * long * SLANT.x, y: middle.y + (share - 0.5) * long * SLANT.y };
  // A blend is its bright colour where the letters are bright, and runs on to the other.
  const colors = accent ? [recolored(from, accent, dark ? 1 : 0), recolored(to, accent, dark ? 0 : 1)] : [from, to];
  return { start: at(begins), end: at(ends), colors };
}

/** Paint for letters in that light. */
export function inkFor(...of: Parameters<typeof lightOn>): SkPaint {
  const { start, end, colors } = lightOn(...of);
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setShader(Skia.Shader.MakeLinearGradient(start, end, colors.map((hex) => Skia.Color(hex)), null, TileMode.Clamp));
  return paint;
}

type LettersProps = Told & { big: Big; dark: boolean; accent: AccentId; foot: number; k: number; width: number; inView: boolean };

function Letters({ big, dark, accent, foot, k, width, inView, newest, onReady }: LettersProps) {
  const ready = useEffectEvent(onReady);
  useEffect(() => ready(), []);
  const written = { dark, foot, k, width };
  return big.kind === 'clock' ? (
    <Clock {...written} accent={accent} startedAt={big.startedAt} ticking={inView && newest} />
  ) : (
    <Words {...written} kind={big.kind} text={big.text} />
  );
}

type Written = { dark: boolean; foot: number; k: number; width: number };

/** A name or a total, a line under a line. */
function Words({ kind, text, dark, foot, k, width }: Written & { kind: 'name' | 'rest' | 'total'; text: string }) {
  const { picture, top, height } = useMemo(() => {
    const { size, lines } = (kind === 'total' ? totalOf : lettersOf)(text, width - 2 * EDGE, wideCloser, k);
    const top = Math.floor(foot - lines[0].over - UP * size);
    const at = foot - top;
    const paint = inkFor(kind, dark, at - lines[0].over - CAP * size, at, width);
    return {
      top,
      height: Math.ceil(at + UNDER * size),
      picture: createPicture((canvas) => lines.forEach((line) => drawCloser(canvas, line.text, size, EDGE, at - line.over, paint))),
    };
  }, [kind, text, dark, foot, k, width]);
  return <Lettering picture={picture} top={top} height={height} />;
}

let said = '';
const says = (text: string) => {
  said = text;
};
/** What the running workout's clock said last: on its way to another page it says the same. */
export const clockSays = () => said;

/** A running workout's clock. Its part of the page is the same however large its figures are. */
function Clock({ startedAt, dark, accent, foot, k, width, ticking }: Written & { accent: AccentId; startedAt: number; ticking: boolean }) {
  // On its way to another page it's drawn there, and stands still here till that has it.
  const gliding = useGliding();
  const text = formatDuration(useSeconds(startedAt, false, ticking && !gliding));
  useEffect(() => says(text), [text]);
  const top = Math.floor(foot - UP * FIGURES * k);
  // Each figure is drawn at 100 and scaled, so its light is laid out in that.
  const paint = useMemo(() => inkFor('clock', dark, -CAP * 100, 0, width, accent), [dark, accent, width]);
  const picture = useMemo(() => {
    const { size, figures } = clockOf(text, width - 2 * EDGE, type.widths, k);
    const x = EDGE - bearing('0') * size;
    return createPicture((canvas) =>
      figures.forEach((f) => drawFigure(canvas, f.char, x + f.x, foot - top - f.over, size, paint, type.figures)),
    );
  }, [text, foot, top, k, width, paint]);
  return <Lettering picture={picture} top={top} height={Math.ceil((UP + UNDER) * FIGURES * k)} />;
}

/** The part of the page the letters are drawn on. */
function Lettering({ picture, top, height }: { picture: SkPicture; top: number; height: number }) {
  const beat = useBeat();
  const again = useDerivedValue(() => [{ translateX: 0 * beat.get() }]);
  return (
    <Canvas colorSpace="srgb" style={[styles.canvas, { left: 0, top, height }]}>
      <Group transform={again}>
        <Drawing picture={picture} />
      </Group>
    </Canvas>
  );
}

const styles = StyleSheet.create({ canvas: { position: 'absolute', right: 0 } });
