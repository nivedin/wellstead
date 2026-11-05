import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import {
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

/**
 * Light leaks on a near-black burgundy, finished with film grain. One shader pass: three soft lights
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

/** The lights and the near-black they sit on, as hex. */
export type GradientColors = { base: string; left: string; right: string; low: string };

/** The app's own: burgundy light leaks. */
export const burgundy: GradientColors = { base: '#14050B', left: '#B0244F', right: '#D9506F', low: '#FFC9D3' };

type Props = {
  colors?: GradientColors;
  /** The page colour the bottom edge fades into, as hex. No fade when left out. */
  fadeTo?: string;
  /** The lights stay where they start: for many at once, such as cards in a deck. */
  still?: boolean;
  /** Where the lights start, so gradients side by side differ. */
  seed?: number;
  /** 0 at rest, 1 while pressed: the lights swell. */
  pressed?: SharedValue<number>;
};

/** Fills its parent. Drifts only while the screen is focused and Reduce Motion is off. */
export function GrainyGradient({ colors = burgundy, fadeTo, still = false, seed = 4, pressed }: Props) {
  const base = rgb(colors.base);
  const left = rgb(colors.left);
  const right = rgb(colors.right);
  const low = useColorScheme() === 'dark' ? nightLow(rgb(colors.low), right) : rgb(colors.low);
  const page = rgb(fadeTo ?? colors.base);
  const fade = fadeTo ? 1 : 0;
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const size = useSharedValue({ width: 0, height: 0 });
  const time = useSharedValue(seed);

  const clock = useFrameCallback((frame) => {
    time.set(time.get() + (frame.timeSincePreviousFrame ?? 16) / 1000);
  }, false);

  useEffect(() => {
    const moving = focused && !reduceMotion && !still;
    // On iOS a canvas inside a modal that's still sliding in loses its first frame, and a still one has no second.
    clock.setActive(true);
    if (moving) return;
    const settle = setTimeout(() => clock.setActive(false), 600);
    return () => clearTimeout(settle);
  }, [clock, focused, reduceMotion, still]);

  const uniforms = useDerivedValue(() => {
    const { width, height } = size.get();
    return {
      size: [Math.max(width, 1), Math.max(height, 1)],
      time: time.get(),
      bloom: pressed?.get() ?? 0,
      base,
      left,
      right,
      low,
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
