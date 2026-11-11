import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import {
  Easing,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import type { GradientColors } from '@/constants/accents';
import { useColors } from '@/constants/theme';

/**
 * Light leaks on a near-black shade of the accent, finished with film grain. One shader pass: three soft lights
 * screened over the base, per-pixel grain that's strongest where it's bright, then a fade into the page.
 */
const effect = Skia.RuntimeEffect.Make(`
uniform float2 size;
uniform float time;
uniform float bloom;
uniform float3 base;
uniform float3 left;
uniform float3 right;
uniform float3 low;
uniform float3 page;
uniform float fade;

float glow(float2 uv, float2 center, float2 spread) {
  float2 d = (uv - center) / spread;
  return exp(-dot(d, d));
}

float3 screen(float3 a, float3 b) {
  return 1.0 - (1.0 - a) * (1.0 - b);
}

float hash(float2 p) {
  float3 q = fract(float3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

half4 main(float2 xy) {
  float2 uv = xy / size;
  float swell = 1.0 + 0.3 * bloom;
  float a = glow(uv, float2(-0.02 + 0.06 * sin(time * 0.29), 0.55 + 0.2 * sin(time * 0.21)), float2(0.34, 1.0) * swell);
  float b = glow(uv, float2(1.04 + 0.05 * sin(time * 0.23 + 2.0), 0.2 + 0.15 * sin(time * 0.17 + 1.0)), float2(0.3, 0.85) * swell);
  float c = glow(uv, float2(0.55 + 0.12 * sin(time * 0.19 + 4.0), 0.86), float2(0.32, 0.3) * swell);
  float3 color = base;
  color = screen(color, left * a);
  color = screen(color, right * b);
  color = screen(color, low * c);
  float n = hash(xy * 7.0) - 0.5;
  float light = dot(color, float3(0.299, 0.587, 0.114));
  color += n * (0.06 + 0.22 * light);
  color = mix(color, page, fade * smoothstep(0.68, 1.0, uv.y));
  return half4(half3(clamp(color, 0.0, 1.0)), 1.0);
}
`)!;

const rgb = (hex: string) => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
];

/** On a dark page a pale light turns to grey haze: the low light takes the right light's hue, dimmed. */
const nightLow = (low: number[], right: number[]) => low.map((v, i) => (v + (right[i] - v) * 0.85) * 0.5);

type Props = {
  /** The accent's own when left out. */
  colors?: GradientColors;
  /** The page colour the bottom edge fades into, as hex. No fade when left out. */
  fadeTo?: string;
  /** The lights stay where they start. */
  still?: boolean;
  /** 0 at rest, 1 while pressed: the lights swell. */
  pressed?: SharedValue<number>;
  /** Keeps the low light dim in either theme, for a whole page of white text over it. */
  deep?: boolean;
};

/** How long the lights take to turn from one accent's colours to another's. */
const TURN = 500;

/**
 * Fills its parent. Drifts only while the screen is focused and Reduce Motion is off. When its colours
 * change, as on picking another accent, the lights turn to them rather than switch.
 */
export function GrainyGradient(props: Props) {
  const focused = useIsFocused();
  return <Lights {...props} still={props.still || !focused} />;
}

/** The same, for above the navigator, where there's no screen to be focused. */
export function Lights({ colors: given, fadeTo, still = false, pressed, deep = false }: Props) {
  const accentGradient = useColors().gradient;
  const colors = given ?? accentGradient;
  const base = rgb(colors.base);
  const left = rgb(colors.left);
  const right = rgb(colors.right);
  const dark = useColorScheme() === 'dark';
  const low = dark || deep ? nightLow(rgb(colors.low), right) : rgb(colors.low);
  const page = rgb(fadeTo ?? colors.base);
  const fade = fadeTo ? 1 : 0;
  const reduceMotion = useReducedMotion();
  // The four lights end to end: where they're turning from, where to, and how far along.
  const lights = [...base, ...left, ...right, ...low];
  const turnFrom = useSharedValue(lights);
  const turnTo = useSharedValue(lights);
  const turned = useSharedValue(1);
  const shade = lights.join();

  useEffect(() => {
    const [a, b, t] = [turnFrom.get(), turnTo.get(), turned.get()];
    turnFrom.set(a.map((v, i) => v + (b[i] - v) * t));
    turnTo.set(lights);
    turned.set(0);
    turned.set(withTiming(1, { duration: reduceMotion ? 0 : TURN, easing: Easing.out(Easing.cubic) }));
    // `shade` is the lights as a string: the array is new every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shade, reduceMotion]);

  const size = useSharedValue({ width: 0, height: 0 });
  const time = useSharedValue(4);

  const clock = useFrameCallback((frame) => {
    time.set(time.get() + (frame.timeSincePreviousFrame ?? 16) / 1000);
  }, false);

  useEffect(() => {
    const moving = !reduceMotion && !still;
    // On iOS a canvas inside a modal that's still sliding in loses its first frame, and a still one has no second.
    clock.setActive(true);
    if (moving) return;
    const settle = setTimeout(() => clock.setActive(false), 600);
    return () => clearTimeout(settle);
  }, [clock, reduceMotion, still]);

  const uniforms = useDerivedValue(() => {
    const { width, height } = size.get();
    const [a, b, t] = [turnFrom.get(), turnTo.get(), turned.get()];
    const light = (at: number) => [0, 1, 2].map((i) => a[at + i] + (b[at + i] - a[at + i]) * t);
    return {
      size: [Math.max(width, 1), Math.max(height, 1)],
      time: time.get(),
      bloom: pressed?.get() ?? 0,
      base: light(0),
      left: light(3),
      right: light(6),
      low: light(9),
      page,
      fade,
    };
  });

  return (
    <Canvas style={StyleSheet.absoluteFill} onSize={size} pointerEvents="none">
      <Fill>
        <Shader source={effect} uniforms={uniforms} />
      </Fill>
    </Canvas>
  );
}
