import {
  createPicture,
  Group,
  ImageShader,
  Picture as Drawing,
  Rect,
  Shader,
  Skia,
  TileMode,
  type SkCanvas,
} from '@shopify/react-native-skia';
import { useEffect, useRef } from 'react';
import { PixelRatio, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import type { AccentId } from '@/constants/accents';
import { HUNG, RESTING, spot, STAGE, warp } from '@/lib/one/camera';
import { clockFigures } from '@/lib/one/figures';
import { restIn, restOut, restStill } from '@/lib/one/handover';
import { GLOWING, hotBar, over, type Ends } from '@/lib/one/hot-bar';
import { recolored } from '@/lib/one/recolor';
import type { Fit, Glow } from '@/lib/one/scenes';
import { useSeconds } from '@/lib/one/use-seconds';
import { systemFont } from '@/lib/system-font';
import { formatDuration } from '@/lib/units';

import { Body } from './body';
import { type, useRestPictures } from './pictures';
import { Air, Breathing, CLOSER, fadeTo, Sheet, showing, useBeat, type Passing } from './scene';

type Props = Passing & {
  fit: Fit;
  dark: boolean;
  accent: AccentId;
  /** The muscles just worked. */
  glow: Glow;
  /** Where the lift left the bar that comes over to glow; null after work without one, when it's lit where it hangs. */
  from: Ends | null;
  endsAt: number;
  /** How long the whole rest is, in seconds: the bar is as hot as the share of it that's left. */
  total: number;
};

/** The hot bar: three bands, brightest inside, in a haze of their own light, and the cold bar where the heat has left. */
const hot = Skia.RuntimeEffect.Make(`
uniform shader bar;
uniform float2 at;
uniform float2 dir;
uniform float thick;
uniform float grows;
uniform float2 ends;
uniform float edge;
uniform float tall;
uniform float3 rim;
uniform float3 inner;
uniform float3 core;
uniform float2 bands;
uniform float3 haze;
uniform float deep;
uniform float cold;
uniform float on;
uniform float pixel;

float within(float y, float h) {
  return clamp((h - y) / pixel + 0.5, 0.0, 1.0);
}
half4 main(float2 p) {
  float2 d = p - at;
  float x = dot(d, dir);
  float y = abs(dot(d, float2(-dir.y, dir.x)));
  float along = clamp((x - ends.x) / edge, 0.0, 1.0) * clamp((ends.y - x) / edge, 0.0, 1.0);
  float q = y / tall;
  float a = q < 0.12 ? mix(0.66, 0.42, q / 0.12)
    : q < 0.32 ? mix(0.42, 0.15, (q - 0.12) / 0.2)
    : q < 0.6 ? mix(0.15, 0.04, (q - 0.32) / 0.28)
    : mix(0.04, 0.0, clamp((q - 0.6) / 0.4, 0.0, 1.0));
  float4 c = float4(haze, 1.0) * a * deep;
  float h = thick + grows * x;
  c = mix(c, float4(rim, 1.0), within(y, h));
  c = mix(c, float4(inner, 1.0), within(y, h * bands.x));
  c = mix(c, float4(core, 1.0), within(y, h * bands.y));
  c *= along;
  float4 b = float4(bar.eval(p)) * cold * (1.0 - along);
  return half4((c + b * (1.0 - c.a)) * on);
}`)!;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** The hot bar's colours, by night and by day. */
const colours = {
  dark: { rim: '#FF5C7C', inner: '#FFB2C2', core: '#FFF0F3', haze: '#F04064', bands: [0.72, 0.42], deep: 1 },
  light: { rim: '#A81843', inner: '#D02C5C', core: '#EE6E8E', haze: '#C81E4C', bands: [0.62, 0.26], deep: 0.42 },
};
const EMBER = { dark: '#FF7F9A', light: '#C8234F' };
const AIR = '#E04060';
const INK = { dark: '#FFFFFF', light: '#131316' };

/** The clock's face, 390 × 200, and how it stands on the bar in the room: a point of it is as large as one at the bar. */
const FACE = { width: STAGE.width, height: 200, foot: 196, size: 172 };
const onBar = (() => {
  const metre = 1 / 276;
  const half = (FACE.width / 2) * metre;
  const at = (x: number, up: number) => spot(RESTING, HUNG[0] + x, HUNG[1], HUNG[2] + 0.0125 + up * metre);
  return warp(FACE.width, FACE.height, [at(-half, 196), at(half, 196), at(half, -4), at(-half, -4)]);
})();

const clockType = systemFont(FACE.size, '700');
const clockPaint = Skia.Paint();
clockPaint.setAntiAlias(true);

/** The time left, standing on the bar and lit by it from below: `tints` run from its foot up. */
function drawClock(canvas: SkCanvas, text: string, tints: Float32Array[], light: number) {
  'worklet';
  const figures = clockFigures(text, FACE.size, type.widths);
  clockType.setSize(figures[0]?.size ?? FACE.size);
  clockPaint.setShader(
    Skia.Shader.MakeLinearGradient({ x: 0, y: FACE.foot }, { x: 0, y: 88 }, tints, [0, 0.42, 1], TileMode.Clamp),
  );
  clockPaint.setAlphaf(light);
  canvas.save();
  canvas.concat(onBar);
  for (const { char, x, lift } of figures) canvas.drawText(char, x, FACE.foot - lift, clockPaint, clockType);
  canvas.restore();
}

const clamp = (t: number) => {
  'worklet';
  return Math.min(1, Math.max(0, t));
};
/** A bar left further than this from where it hangs, in points, takes longer to get there. */
const FAR = 110;
const never = ReduceMotion.Never;
const inOut = Easing.inOut(Easing.cubic);

/** The rest: the bar still glows from the set, the time stands on it, and both go down with what's left. */
export function RestScene({ fit, dark, accent, glow, from, endsAt, total, into, out }: Props) {
  const still = useReducedMotion();
  const { pictures, where, bar } = useRestPictures(dark);

  // After a lift from the floor, or a row, the bar has further to come.
  const start = from ?? over;
  const far = Math.hypot(start.middle.x - over.middle.x, start.middle.y - over.middle.y) > FAR;
  const later = far && !still ? 260 : 0;
  const heat = useSharedValue(into ? 0 : 1);
  const swing = useSharedValue(into && from !== null && !still ? 0 : 1);
  const clock = useSharedValue(into ? 0 : 1);
  const lifter = useSharedValue(into ? 0 : 1);
  // With Reduce Motion it's hot all along at once, and its light fades in.
  const lit = useSharedValue(into && still ? 0 : 1);

  const begun = useRef(false);
  useEffect(() => {
    if (out) return;
    const left = (ms: number) => clamp((endsAt - Date.now() - ms) / 1000 / total);
    // It shows how much is left, so it runs down with Reduce Motion too.
    const down = (after: number) =>
      withTiming(0, { duration: Math.max(0, endsAt - Date.now() - after), easing: Easing.linear, reduceMotion: never });
    if (into && !begun.current) {
      const wait = Math.max(0, into.rep + restIn.heat.wait);
      const ms = still ? 0 : restIn.heat.ms;
      const after = wait + ms;
      heat.set(
        withDelay(
          wait,
          withSequence(
            withTiming(left(after), { duration: ms, easing: inOut, reduceMotion: never }),
            down(after),
          ),
          never,
        ),
      );
    } else {
      const ms = begun.current ? 380 : 0;
      heat.set(
        withSequence(
          withTiming(left(ms), { duration: ms, easing: Easing.out(Easing.cubic), reduceMotion: never }),
          down(ms),
        ),
      );
    }
    begun.current = true;
  }, [endsAt, total, into, out, still, heat]);

  useEffect(() => {
    if (out) {
      if (!still) heat.set(withTiming(0, { duration: restOut.heat.ms, easing: inOut, reduceMotion: never }));
      clock.set(fadeTo(0, restOut.clock));
      lifter.set(fadeTo(0, restOut.lifter));
      lit.set(fadeTo(0, still ? restOut.lifter : restOut.glow));
    } else if (into) {
      const after = ({ wait, ms }: { wait: number; ms: number }) => ({ wait: into.rep + wait + later, ms });
      swing.set(withDelay(into.rep + restIn.swing.wait, withTiming(1, { duration: restIn.swing.ms, easing: inOut })));
      clock.set(fadeTo(1, still ? restStill : after(restIn.clock)));
      lifter.set(fadeTo(1, still ? restStill : after(restIn.lifter)));
      if (still) lit.set(fadeTo(1, restStill));
    }
  }, [into, out, later, still, heat, swing, clock, lifter, lit]);

  const text = formatDuration(useSeconds(endsAt, true));
  const said = useSharedValue(text);
  useEffect(() => said.set(text), [text, said]);

  const by = dark ? 'dark' : 'light';
  const { bands, deep, ...own } = colours[by];
  const tone = (hex: string) => rgb(recolored(hex, accent));
  const fixed = {
    rim: tone(own.rim),
    inner: tone(own.inner),
    core: tone(own.core),
    // A blend's other colour is the light round it.
    haze: rgb(recolored(own.haze, accent, 0)),
    bands,
    deep,
    pixel: 1 / (fit.k * PixelRatio.get()),
  };
  // In steps no one could see, each read by what it's for, so nothing's drawn again with every frame of a rest.
  const reached = useDerivedValue(() => Math.round(GLOWING * 2 * heat.get()) / 2);
  const level = useDerivedValue(() => Math.round(heat.get() * 75) / 75);
  const steady = useDerivedValue(() => Math.ceil(heat.get() * 240) / 240);
  const uniforms = useDerivedValue(() => {
    const reach = reached.get();
    const b = hotBar(start, swing.get());
    const shown = reach > 0.5;
    return {
      ...fixed,
      at: [b.x, b.y],
      dir: [b.dx, b.dy],
      thick: b.half,
      grows: b.grows,
      ends: shown ? [Math.max(-reach, b.from), Math.min(reach, b.to)] : [1e4, 1e4 + 1],
      edge: Math.max(1, Math.min(40, reach)),
      tall: Math.min(48, 6 + reach * 0.42),
      cold: clamp((swing.get() - 0.97) / 0.03) * lifter.get(),
      on: lit.get(),
    };
  });

  const beat = useBeat();
  const ink = rgb(INK[by]);
  const ember = tone(EMBER[by]);
  const time = useDerivedValue(() => {
    beat.get();
    const h = level.get();
    const tint = h > 0 ? 0.25 + 0.75 * h : 0;
    const at = (share: number) => Float32Array.of(...ink.map((v, i) => v + (ember[i] - v) * share * tint), 1);
    const tints = [at(1), at(0.42), at(0)];
    const now = said.get();
    const light = clock.get();
    return createPicture((canvas) => drawClock(canvas, now, tints, light));
  });
  const warmth = useAnimatedStyle(() => ({ opacity: steady.get() > 0 ? lit.get() * (0.2 + 0.8 * steady.get()) : 0 }));
  const seen = useAnimatedStyle(() => showing(lifter.get()));
  // Its muscles are lit as much by the cold light as by the bar's.
  const warm = useDerivedValue(() => (steady.get() > 0 ? 0.16 + 0.84 * steady.get() : 0));

  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, warmth]}>
        <Air fit={fit} dark={dark} warm={recolored(AIR, accent, 0)} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, seen]}>
        <Breathing fit={fit} foot={690} by={0.0042}>
          <Sheet fit={fit} top={330}>
            {pictures && where && (
              <Group transform={CLOSER}>
                <Body pictures={pictures} masks={where} glow={glow} heat={warm} accent={accent} />
              </Group>
            )}
          </Sheet>
        </Breathing>
      </Animated.View>
      <Sheet fit={fit} top={130} foot={460}>
        <Drawing picture={time} />
        <Group transform={CLOSER}>
          {bar && (
            <Rect x={-60} y={130} width={510} height={330}>
              <Shader source={hot} uniforms={uniforms}>
                <ImageShader image={bar.image} {...bar.to} fit="fill" tx="decal" ty="decal" />
              </Shader>
            </Rect>
          )}
        </Group>
      </Sheet>
    </>
  );
}
