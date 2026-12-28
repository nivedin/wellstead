import {
  BlurStyle,
  createPicture,
  Group,
  Picture as Drawing,
  Rect,
  Shader,
  Skia,
  TileMode,
  type SkCanvas,
} from '@shopify/react-native-skia';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { glowParts, Layer, LIT, make, TINT, tintOf } from '@/components/one/body';
import { drawFigure, inkOf } from '@/components/one/number';
import { loadPictures, masks as standingMasks, sideOf, type, usePictures, type Picture, type Side } from '@/components/one/pictures';
import { fadeTo, Sheet, useBeat } from '@/components/one/scene';
import type { AccentId } from '@/constants/accents';
import { CAP, place, spread } from '@/lib/one/figures';
import { recolored } from '@/lib/one/recolor';
import type { Fit, Glow } from '@/lib/one/scenes';
import { useSeconds } from '@/lib/one/use-seconds';
import { clockOn, type Load } from '@/lib/tabs/name';
import type { Shot } from '@/lib/tabs/shot';
import { fades, onBar, RAISED, standing, type Under } from '@/lib/tabs/under';
import { formatDuration } from '@/lib/units';

import * as art from './art';
import { drawName } from './lettering';

/** A canvas on Android blinks when its view stops or starts being quite opaque, so there it never is. */
const FULL = process.env.EXPO_OS === 'android' ? 0.999 : 1;

/** How much of a canvas shows: never quite none, which would hold iOS up when it's drawn to again. */
export const seen = (opacity: number) => {
  'worklet';
  return { opacity: Math.max(0.004, Math.min(FULL, opacity)) };
};

/** How much of what's over a canvas shows. iOS holds up a canvas that's wholly covered too, so there it never quite is. */
export const COVERS = process.env.EXPO_OS === 'ios' ? 0.996 : FULL;
export const covers = (opacity: number) => {
  'worklet';
  return seen(Math.min(COVERS, opacity));
};

/** The body, its muscles lit, going out to the page towards its foot. */
const body = make(`uniform shader plain;
uniform shader lit;
uniform float2 fade;${LIT}${TINT}
half4 main(float2 p) {
  half4 c = tinted(mix(plain.eval(p), lit.eval(p), litAt(p)));
  return c * clamp((fade.y - p.y) / (fade.y - fade.x), 0.0, 1.0);
}`);

/** The same under a bar that's hot up to \`at\`: darker, and in the light of as much of it as is. */
const under = make(`uniform shader plain;
uniform shader lit;
uniform shader hot;
uniform float2 fade;
uniform float at;${LIT}${TINT}
half4 main(float2 p) {
  half4 c = tinted(mix(plain.eval(p), lit.eval(p), litAt(p)));
  half4 light = tinted(half4(hot.eval(p).rgb, 1.0));
  float near = 0.9 * clamp((at - p.x) / 120.0 + 0.5, 0.0, 1.0);
  c.rgb = min(1.0 - (1.0 - c.rgb * 0.72) * (1.0 - light.rgb * near), c.a);
  return c * clamp((fade.y - p.y) / (fade.y - fade.x), 0.0, 1.0);
}`);

/** The bar over the lifter's hands, hot from its left end to \`at\`. It ends softly where its picture does. */
const bar = make(`uniform shader cold;
uniform shader hot;
uniform float at;
uniform float dim;
uniform float2 ends;${TINT}
half4 main(float2 p) {
  half4 c = cold.eval(p);
  c.rgb *= dim;
  c = tinted(mix(c, hot.eval(p), clamp((at - p.x) / 24.0 + 0.5, 0.0, 1.0)));
  return c * clamp(min(p.x - ends.x, ends.y - p.x) / 26.0, 0.0, 1.0);
}`);

/** Nothing of the bar is hot. */
const COLD = -1000;
/** The part of the stage that's drawn on, and where it starts with light round a running clock: as far up as that reaches. */
const TOP = 90;
const GLOWS = 40;
const FOOT = 580;

const maskNames = (name: string) => [0, 1, 2, 3].map((i) => `${name}-${i}`);

type Needs = { side: Side; names: string[] }[];

function needsOfLifter(view: Under, load: Load, dark: boolean, hot: boolean): [body: Needs[0], where: Needs[0], bar: Needs[0]] {
  const side: Side = dark ? art.dark : art.light;
  const name = `under-${view}`;
  return [
    { side, names: [`${name}-0`, `${name}-1`, ...(hot && dark ? [`${name}-hot`] : [])] },
    { side: art.mask, names: maskNames(name) },
    { side, names: [`bar-${view}-${load === 'rest' ? 'loaded' : load}`, ...(hot ? [`bar-${view}-hot`] : [])] },
  ];
}
const needsOfRest = (dark: boolean): Needs => [
  { side: dark ? art.dark : sideOf(false), names: dark ? ['day-off-0', 'day-off-1'] : ['seat-cold-0', 'seat-cold-1'] },
  { side: standingMasks, names: maskNames('seat') },
  { side: sideOf(dark), names: ['rest-bar'] },
];

/** Every picture a shot is drawn from. */
function needsOf(shot: Shot, dark: boolean): Needs {
  switch (shot.kind) {
    case 'under':
      return needsOfLifter(shot.view, shot.load, dark, false);
    case 'run':
      return needsOfLifter(shot.view, 'loaded', dark, true);
    case 'rest':
      return needsOfRest(dark);
    case 'done':
      return [
        { side: sideOf(dark), names: [`${shot.figure}-0`, `${shot.figure}-1`] },
        { side: standingMasks, names: maskNames(shot.figure) },
      ];
  }
}

type SceneProps = { fit: Fit; dark: boolean; accent: AccentId };

/** What changes while it's looked at, where it does: how much of the glow shows, the accent's turn, and where the foot goes out. */
export type Live = {
  heat: SharedValue<number>;
  tint: SharedValue<ReturnType<typeof tintOf>>;
  fade: SharedValue<readonly [number, number]>;
};

type StandingProps = { pictures: Picture[]; where: Picture[]; glow: Glow; accent: AccentId; fade: readonly [number, number]; live?: Live };

/** A body with nothing over it: what it's lit by is in the pictures. */
function Standing({ pictures, where, glow, accent, fade, live }: StandingProps) {
  const beat = useBeat();
  const uniforms = { ...tintOf(accent), ...glowParts(glow), fade: [...fade] };
  const again = useDerivedValue(() => {
    beat.get();
    if (!live) return uniforms;
    const heat = live.heat.get();
    const lit = (part: number[]) => part.map((v) => v * heat);
    const [glow0, glow1, glow2, glow3] = [uniforms.glow0, uniforms.glow1, uniforms.glow2, uniforms.glow3].map(lit);
    return { ...live.tint.get(), glow0, glow1, glow2, glow3, fade: [...live.fade.get()] };
  });
  const on = pictures[0].to;
  return (
    <Rect {...on}>
      <Shader source={body} uniforms={again}>
        {[...pictures, ...where].map(({ image }, i) => (
          <Layer key={i} image={image} on={on} />
        ))}
      </Shader>
    </Rect>
  );
}

type LifterProps = {
  dark: boolean;
  accent: AccentId;
  view: Under;
  glow: Glow;
  load: Load;
  /** How far along the bar it's hot, on the stage; left out, none of it is, nor will be. */
  at?: SharedValue<number>;
  live?: Live;
};

/** The pictures of someone holding a bar, to have them ahead. */
export const picturesOf = (view: Under, load: Load, dark: boolean) => needsOfLifter(view, load, dark, false);

/** Someone holding a bar overhead, or squatting with it. */
export function Lifter({ dark, accent, view, glow, load, at, live }: LifterProps) {
  const hot = at !== undefined;
  const [bodyNeeds, whereNeeds, barNeeds] = needsOfLifter(view, load, dark, hot);
  const pictures = usePictures(bodyNeeds.side, bodyNeeds.names);
  const where = usePictures(whereNeeds.side, whereNeeds.names);
  const held = usePictures(barNeeds.side, barNeeds.names);
  const cold = useSharedValue(COLD);
  const edge = at ?? cold;
  const tint = tintOf(accent);
  const fade = [...fades[view]];
  const muscles = glowParts(glow);
  const onThem = useDerivedValue(() => ({ ...tint, ...muscles, fade, at: edge.get() }));
  const box = held?.[0].to;
  const ends = box ? [box.x, box.x + box.width] : [0, 0];
  const dim = hot && dark ? 0.8 : 1;
  const beat = useBeat();
  const onIt = useDerivedValue(() => (beat.get(), { ...(live ? live.tint.get() : tint), at: edge.get(), dim, ends }));
  if (!pictures || !where || !held || !box) return null;
  const on = pictures[0].to;
  return (
    <>
      {hot && dark ? (
        <Rect {...on}>
          <Shader source={under} uniforms={onThem}>
            {[...pictures, ...where].map(({ image }, i) => (
              <Layer key={i} image={image} on={on} />
            ))}
          </Shader>
        </Rect>
      ) : (
        <Standing pictures={pictures} where={where} glow={glow} accent={accent} fade={fades[view]} live={live} />
      )}
      <Rect {...box}>
        <Shader source={bar} uniforms={onIt}>
          <Layer image={held[0].image} on={box} />
          <Layer image={(held[1] ?? held[0]).image} on={box} />
        </Shader>
      </Rect>
    </>
  );
}

/** Draws on the sheet that stands on the bar. */
function onSheet(canvas: SkCanvas, view: Under | 'rest', draw: () => void) {
  canvas.save();
  canvas.concat(standing(view));
  draw();
  canvas.restore();
}

/** A name's light, by night and by day: across it, or where it's cold, from above. */
export const names = {
  lit: { dark: { from: '#FFFFFF', to: '#D3CCCE' }, light: { from: '#1D1D21', to: '#111114' } },
  cold: { dark: { from: '#DFE3EA', to: '#8D929D' }, light: { from: '#2B2D33', to: '#5A5D66' } },
};

/** A workout's name standing on the bar that's held up for it. */
export function Named({ fit, dark, accent, shot }: SceneProps & { shot: Extract<Shot, { kind: 'under' }> }) {
  const { view, load, name } = shot;
  const written = useMemo(
    () =>
      createPicture((canvas) =>
        onSheet(canvas, view, () => drawName(canvas, name, load, { ...names.lit[dark ? 'dark' : 'light'], down: false })),
      ),
    [view, load, name, dark],
  );
  return (
    <Sheet fit={fit} top={TOP} foot={FOOT}>
      <Drawing picture={written} />
      <Lifter dark={dark} accent={accent} view={view} glow={shot.glow} load={load} />
    </Sheet>
  );
}

/** The clock's colours, from its top down, and the glow round it. */
const hot = {
  dark: { from: '#FFE9EE', to: '#FF8FA8', glow: '#E0405F' },
  light: { from: '#5B0F28', to: '#D8284F', glow: null },
};
const face = Skia.Paint();
face.setAntiAlias(true);
const haze = Skia.Paint();
haze.setAntiAlias(true);
haze.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 30, true));

const rgba = (hex: string) => Float32Array.of(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), 1);

/** Where the bar is hot to with this share of the sets done: from the near side of the first plates to the far side of the last. */
const reach = (view: Under, share: number) => (share <= 0 ? COLD : onBar(view, -0.5 + 1.08 * Math.min(1, share)).x);

/** A running workout: its clock on the bar, as much of which is hot as the share of the sets that's done. */
function Running({ fit, dark, accent, shot, share, ticking }: SceneProps & { shot: Extract<Shot, { kind: 'run' }>; share: number; ticking: boolean }) {
  const { view, glow, startedAt } = shot;
  const still = useReducedMotion();
  const to = reach(view, share);
  const at = useSharedValue(to);
  // It warms up in sight: sets are done on the workout's own page, over this one.
  useEffect(() => {
    if (!ticking || at.get() === to) return;
    if (still || to === COLD) {
      at.set(to);
      return;
    }
    if (at.get() === COLD) at.set(onBar(view, -0.5).x);
    at.set(withTiming(to, { duration: 900, easing: Easing.inOut(Easing.cubic) }));
  }, [to, ticking, still, view, at]);

  const seconds = useSeconds(startedAt, false, ticking);
  const text = formatDuration(seconds);
  const said = useSharedValue(text);
  useEffect(() => said.set(text), [text, said]);

  const beat = useBeat();
  const stand = standing(view);
  const { from, to: foot, glow: air } = hot[dark ? 'dark' : 'light'];
  const tints = [rgba(recolored(from, accent)), rgba(recolored(foot, accent))];
  const round = air ? rgba(recolored(air, accent)) : null;
  const { figures: font, widths } = type;
  const clock = useDerivedValue(() => {
    beat.get();
    const { size, figures } = clockOn(said.get(), 'loaded', widths);
    return createPicture((canvas) => {
      canvas.save();
      canvas.concat(stand);
      if (round) {
        haze.setColor(round);
        haze.setAlphaf(0.62);
        for (const f of figures) drawFigure(canvas, f.char, f.x, f.foot, size, haze, font);
      }
      // Each figure is drawn at 100 and scaled, so its light is laid out in that: from its top to its foot.
      face.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: -58 }, { x: 0, y: -2 }, tints, null, TileMode.Clamp));
      for (const f of figures) drawFigure(canvas, f.char, f.x, f.foot, size, face, font);
      canvas.restore();
    });
  });
  return (
    <Sheet fit={fit} top={round ? GLOWS : TOP} foot={FOOT}>
      <Drawing picture={clock} />
      <Lifter dark={dark} accent={accent} view={view} glow={glow} load="loaded" at={at} />
    </Sheet>
  );
}

/** A rest day: the bar hung up, and the lifter sitting under it in cold light. */
function Resting({ fit, dark, accent, shot }: SceneProps & { shot: Extract<Shot, { kind: 'rest' }> }) {
  const [seatNeeds, whereNeeds, barNeeds] = needsOfRest(dark);
  const seat = usePictures(seatNeeds.side, seatNeeds.names);
  const where = usePictures(whereNeeds.side, whereNeeds.names);
  const hung = usePictures(barNeeds.side, barNeeds.names)?.[0];
  const written = useMemo(
    () =>
      createPicture((canvas) =>
        onSheet(canvas, 'rest', () => drawName(canvas, 'Rest Day', 'rest', { ...names.cold[dark ? 'dark' : 'light'], down: true })),
      ),
    [dark],
  );
  const on = hung?.to;
  return (
    <Sheet fit={fit} top={TOP} foot={FOOT}>
      <Drawing picture={written} />
      <Group transform={[{ translateY: -RAISED }]}>
        {seat && where && (
          <Standing pictures={seat} where={where} glow={shot.glow} accent={accent} fade={[fades.rest[0] + RAISED, fades.rest[1] + RAISED]} />
        )}
        {on && (
          <Rect {...on}>
            <Shader source={bar} uniforms={{ ...tintOf(accent), at: COLD, dim: 1, ends: [on.x - 26, on.x + on.width + 26] }}>
              <Layer image={hung.image} on={on} />
              <Layer image={hung.image} on={on} />
            </Shader>
          </Rect>
        )}
      </Group>
    </Sheet>
  );
}

/** How the figures of One at a Time stand here: a touch smaller, with room for what was done under them; whole, more so. */
const small = { by: 0.9247, from: 352, to: 332, fade: [380, 478] as const };
const whole = { by: 0.74, from: 352, to: 292, fade: [404, 492] as const };
const put = { front: small, back: small, legs: whole, legsback: whole };
/** The total behind them: its foot, and the largest it's drawn. */
const TOTAL = { foot: 230, most: 116 };

/** A finished workout: its total behind who did it. */
function Finished({ fit, dark, accent, shot }: SceneProps & { shot: Extract<Shot, { kind: 'done' }> }) {
  const { figure, glow, figures, word } = shot;
  const pictures = usePictures(sideOf(dark), [`${figure}-0`, `${figure}-1`]);
  const where = usePictures(standingMasks, maskNames(figure));
  const total = useMemo(
    () =>
      createPicture((canvas) => {
        const ink = inkOf(dark);
        const at = place(figures, false, TOTAL.most, ink.widths);
        ink.paint.setAlphaf(1);
        for (const f of spread(figures, at, ink.widths)) drawFigure(canvas, f.char, f.x, TOTAL.foot, f.size, ink.paint, ink.figures);
        ink.quiet.setAlphaf(0.62);
        canvas.drawText(word, at.col, TOTAL.foot - CAP * at.size + 16, ink.quiet, ink.words);
      }),
    [figures, word, dark],
  );
  const { by, from, to, fade } = put[figure];
  const back = (y: number) => (y - to) / by + from;
  return (
    <Sheet fit={fit} top={TOP} foot={FOOT}>
      <Drawing picture={total} />
      {pictures && where && (
        <Group transform={[{ translateX: 195 }, { translateY: to }, { scale: by }, { translateX: -195 }, { translateY: -from }]}>
          <Standing pictures={pictures} where={where} glow={glow} accent={accent} fade={[back(fade[0]), back(fade[1])]} />
        </Group>
      )}
    </Sheet>
  );
}

/** The light that falls on the page behind them: its size and place in shares of the first screen, and its colour. */
export const day = { at: '76% 42% at 55% 37%', dark: '#1D1618', light: '#FFFFFF' };
const pools: Record<Shot['kind'], typeof day> = {
  under: day,
  done: day,
  run: { at: '74% 40% at 38% 31%', dark: '#3B0F1C', light: '#FFDBE3' },
  rest: { at: '80% 40% at 50% 34%', dark: '#14161B', light: '#FFFFFF' },
};

type Props = SceneProps & {
  shot: Shot;
  /** How much of a running workout's sets are done, 0 to 1. */
  share: number;
  /** Its clock is in view. */
  ticking: boolean;
};

/** What makes it another picture. On a rest day the muscles get less tired by the minute: that's the same one, changing. */
const pictureOf = (shot: Shot) => (shot.kind === 'rest' ? shot.kind : JSON.stringify(shot));

/** Today's stage: what the day holds, on the bar. Another day's picture dissolves in over the one before. */
export function TodayStage(props: Props) {
  const { shot } = props;
  const key = pictureOf(shot);
  const [held, setHeld] = useState<{ key: string; shot: Shot; was: { key: string; shot: Shot } | null }>({ key, shot, was: null });
  if (held.key !== key) setHeld({ key, shot, was: { key: held.key, shot: held.shot } });
  const { was } = held;
  return (
    <>
      {was && was.key !== key && (
        <Scene
          key={was.key}
          {...props}
          shot={was.shot}
          onGone={() => setHeld((now) => (now.was?.key === was.key ? { ...now, was: null } : now))}
        />
      )}
      <Scene key={key} {...props} />
    </>
  );
}

const IN = { wait: 0, ms: 420 };
const OUT = { wait: 0, ms: 220 };

function Scene({ onGone, ...props }: Props & { onGone?: () => void }) {
  const { shot, dark, accent, share, ticking } = props;
  const light = useSharedValue(0);
  const leaving = onGone !== undefined;
  // It comes in whole, once its pictures are here; without them there's still what's written.
  const [ready, setReady] = useState(false);
  const load = useEffectEvent(() => Promise.all(needsOf(shot, dark).map(({ side, names }) => loadPictures(side, names))));
  useEffect(() => {
    let wanted = true;
    const here = () => wanted && setReady(true);
    load().then(here, here);
    return () => {
      wanted = false;
    };
  }, []);
  useEffect(() => {
    if (leaving) light.set(fadeTo(0, OUT, Easing.out(Easing.quad)));
    else if (ready) light.set(fadeTo(1, IN, Easing.out(Easing.quad)));
  }, [leaving, ready, light]);
  const gone = useEffectEvent(() => onGone?.());
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => gone(), OUT.ms + 40);
    return () => clearTimeout(timer);
  }, [leaving]);
  const fade = useAnimatedStyle(() => seen(light.get()));
  const { at, ...pool } = pools[shot.kind];
  const tone = pool[dark ? 'dark' : 'light'];
  const colour = shot.kind === 'run' ? recolored(tone, accent) : tone;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fade]}>
      <View style={[styles.pool, { experimental_backgroundImage: `radial-gradient(${at}, ${colour}, ${colour}00)` }]} />
      {shot.kind === 'under' ? (
        <Named {...props} shot={shot} />
      ) : shot.kind === 'run' ? (
        <Running {...props} shot={shot} share={share} ticking={ticking && !leaving} />
      ) : shot.kind === 'done' ? (
        <Finished {...props} shot={shot} />
      ) : (
        <Resting {...props} shot={shot} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // It runs on under what comes after the first screen.
  pool: { position: 'absolute', top: 0, left: 0, right: 0, bottom: -90 },
});
