import { Canvas, Fill, FilterMode, ImageShader, MipmapMode, Shader, Skia, useImage, type DataSourceParam, type SkImage } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import {
  Easing,
  useAnimatedReaction,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useColors } from '@/constants/theme';
import type { PlusProduct } from '@/lib/plus-protocol';

/**
 * The paywall's lifter, made of dust: one clean and press, with the bar at the hips for Monthly, at the shoulders for
 * Yearly and overhead for Lifetime. Choosing a plan plays the lift to its place.
 *
 * The pictures hold no colours but how much of the body's clay, of the accent and of its glow each point has, in red,
 * green and blue, so one film does for every accent: the shader mixes them, then brings them into range as the website's
 * hero does (three.js's Neutral tone mapping).
 */

/** The film is a sheet of 8 by 5 frames, 30 a second, made to be shown 428 by 440 points. */
const COLUMNS = 8;
const FRAME = { width: 511, height: 526 };
const FRAME_TIME = 1000 / 30;
export const LIFTER = { width: 428, height: 440 };
/** Under the picture, for the light around it to fade in. */
const AIR = 60;
/** The width of the stills, one for each place the bar rests. */
const STILL = 1284;

/** The frame each plan's bar rests at, and its still among the three. */
const rests: Record<PlusProduct, { frame: number; still: number }> = {
  'dailygoals.plus.monthly': { frame: 0, still: 0 },
  'dailygoals.plus.yearly': { frame: 25, still: 1 },
  'dailygoals.plus.lifetime': { frame: 39, still: 2 },
};

const effect = Skia.RuntimeEffect.Make(`
uniform shader film;
uniform shader low;
uniform shader middle;
uniform shader high;
uniform float2 size;
uniform float left;
uniform float2 frameSize;
uniform float stillWidth;
uniform float frame;
uniform float moving;
uniform float3 still;
uniform float3 clay;
uniform float3 accent;
uniform float3 glow;
uniform float3 air;
uniform float shown;

float3 tone(float3 c) {
  float least = min(c.r, min(c.g, c.b));
  c -= least < 0.08 ? least - 6.25 * least * least : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < 0.76) return c;
  float eased = 1.0 - 0.0576 / (peak - 0.52);
  c *= eased / peak;
  return mix(float3(eased), c, 1.0 / (0.15 * (peak - eased) + 1.0));
}

float3 encode(float3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, 0.0001), float3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

half4 main(float2 xy) {
  float2 uv = float2(xy.x - left, xy.y) / size;
  float3 parts = float3(0.0);
  if (uv.y < 1.0 && uv.x > 0.0 && uv.x < 1.0) {
    if (moving > 0.0) {
      float2 cell = float2(mod(frame, ${COLUMNS}.0), floor(frame / ${COLUMNS}.0));
      float2 at = clamp(uv * frameSize, float2(0.5), frameSize - 0.5);
      parts += moving * float3(film.eval(cell * frameSize + at).rgb);
    }
    if (moving < 1.0) {
      float2 at = uv * float2(stillWidth, stillWidth * size.y / size.x);
      float3 rest = float3(0.0);
      if (still.x > 0.0) rest += still.x * float3(low.eval(at).rgb);
      if (still.y > 0.0) rest += still.y * float3(middle.eval(at).rgb);
      if (still.z > 0.0) rest += still.z * float3(high.eval(at).rgb);
      parts += (1.0 - moving) * rest;
    }
  }
  parts = pow(max(parts, 0.0), float3(2.2)) * 3.0;
  float3 body = encode(clamp(tone(clay * parts.r + accent * parts.g + glow * parts.b), 0.0, 1.0));
  body *= shown * (1.0 - smoothstep(0.74, 0.97, uv.y));
  float light = max(0.0, 1.0 - length((uv - float2(0.5, 0.59)) / float2(0.58, 0.523)));
  // A touch of noise, or so dark a light shows its steps.
  float grain = fract(sin(dot(xy, float2(12.9898, 78.233))) * 43758.5453) - 0.5;
  float3 behind = max(air * 0.55 * light + grain * 0.012 * step(0.001, light), 0.0);
  return half4(half3(1.0 - (1.0 - behind) * (1.0 - body)), 1.0);
}
`)!;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const linear = (hex: string) => rgb(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
const clay = linear('#D9D3D6');

const sampling = { filter: FilterMode.Linear, mipmap: MipmapMode.None };

/** How long the page takes to slide in: the opening lift waits for it, and for frames to come steadily. */
const SLIDE = 650;
const STEADY = 4;

/** A picture, unpacked here: left to the first frame that draws it, the film would hold that one up for half a second. */
function usePicture(source: DataSourceParam) {
  const image = useImage(source);
  return useMemo(() => image?.makeNonTextureImage() ?? null, [image]);
}

type Props = {
  plan: PlusProduct;
  /** How wide it's drawn, in points, in the middle of `across`, which its light fills. */
  width: number;
  across: number;
  /** Lifts from the hips to the plan's place as it appears. */
  opens?: boolean;
};

export function PlusLifter({ plan, width, across, opens = false }: Props) {
  const film = usePicture(require('../../assets/plus/lifter-film.webp'));
  const low = usePicture(require('../../assets/plus/lifter-monthly.webp'));
  const middle = usePicture(require('../../assets/plus/lifter-yearly.webp'));
  const high = usePicture(require('../../assets/plus/lifter-lifetime.webp'));
  const height = (width / LIFTER.width) * LIFTER.height;
  // Read out here: what's inside a canvas is given no context, and would always have burgundy.
  const colors = useColors();
  return (
    <Canvas style={{ width: across, height: height + AIR }} pointerEvents="none">
      {film && low && middle && high && (
        <Lift
          plan={plan}
          width={width}
          height={height}
          left={(across - width) / 2}
          opens={opens}
          colors={colors}
          film={film}
          low={low}
          middle={middle}
          high={high}
        />
      )}
    </Canvas>
  );
}

function Lift({
  plan,
  width,
  height,
  left,
  opens,
  colors: c,
  film,
  low,
  middle,
  high,
}: {
  plan: PlusProduct;
  width: number;
  height: number;
  left: number;
  opens: boolean;
  colors: ReturnType<typeof useColors>;
  film: SkImage;
  low: SkImage;
  middle: SkImage;
  high: SkImage;
}) {
  const calm = useReducedMotion();
  const start = rests[opens && !calm ? 'dailygoals.plus.monthly' : plan];
  const frame = useSharedValue<number>(start.frame);
  /** 1 while the film shows, 0 on a still. */
  const moving = useSharedValue(0);
  const from = useSharedValue<number>(start.still);
  const to = useSharedValue<number>(start.still);
  const turned = useSharedValue(1);
  const shown = useSharedValue(0);

  useEffect(() => {
    shown.set(withTiming(1, { duration: 300 }));
  }, [shown]);

  // The first frame takes its time, sending the pictures to the graphics chip, and a lift timed from before it would be
  // over by the next one.
  const [waiting, setWaiting] = useState(opens && !calm);
  const ready = useSharedValue(!waiting);
  const steady = useSharedValue(0);
  const opening = useFrameCallback((info) => {
    if (ready.get()) return;
    steady.set((info.timeSincePreviousFrame ?? 1000) < 50 ? steady.get() + 1 : 0);
    if (info.timeSinceFirstFrame < SLIDE || steady.get() < STEADY) return;
    ready.set(true);
    scheduleOnRN(setWaiting, false);
  }, false);
  useEffect(() => opening.setActive(waiting), [opening, waiting]);

  const goal = useSharedValue(rests[plan]);
  useEffect(() => {
    goal.set(rests[plan]);
  }, [plan, goal]);
  useAnimatedReaction(
    () => (ready.get() ? goal.get() : null),
    (now) => {
      if (!now) return;
      if (calm) change(now.still, from, to, turned);
      else lift(now, frame, moving, from, to, turned);
    },
  );

  const accent = linear(c.accentBright);
  const glow = linear(c.gradient.right);
  const air = rgb(c.gradient.left).map((v) => v * 0.87);
  const uniforms = useDerivedValue(() => {
    const still = [0, 0, 0];
    still[from.get()] += 1 - turned.get();
    still[to.get()] += turned.get();
    return {
      size: [width, height],
      left,
      frameSize: [FRAME.width, FRAME.height],
      stillWidth: STILL,
      frame: Math.round(frame.get()),
      moving: moving.get(),
      still,
      clay,
      accent,
      glow,
      air,
      shown: shown.get(),
    };
  });

  return (
    <Fill>
      <Shader source={effect} uniforms={uniforms}>
        {[film, low, middle, high].map((image, i) => (
          <ImageShader key={i} image={image} fit="none" tx="decal" ty="decal" sampling={sampling} />
        ))}
      </Shader>
    </Fill>
  );
}

/** Plays the lift from where the bar is to `goal`, then rests on its still. */
function lift(
  goal: { frame: number; still: number },
  frame: SharedValue<number>,
  moving: SharedValue<number>,
  from: SharedValue<number>,
  to: SharedValue<number>,
  turned: SharedValue<number>,
) {
  'worklet';
  const far = Math.abs(goal.frame - frame.get());
  if (far === 0 && moving.get() === 0) return;
  moving.set(withTiming(1, { duration: 80 }));
  frame.set(
    withTiming(goal.frame, { duration: far * FRAME_TIME, easing: Easing.linear }, (finished) => {
      'worklet';
      if (!finished) return;
      from.set(goal.still);
      to.set(goal.still);
      turned.set(1);
      moving.set(withTiming(0, { duration: 160 }));
    }),
  );
}

/** With Reduce Motion: one still fades into another. */
function change(still: number, from: SharedValue<number>, to: SharedValue<number>, turned: SharedValue<number>) {
  'worklet';
  if (to.get() === still) return;
  from.set(to.get());
  to.set(still);
  turned.set(0);
  turned.set(withTiming(1, { duration: 250 }));
}
