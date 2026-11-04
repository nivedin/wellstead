import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import {
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

/**
 * A burgundy surface lit from just below its bottom edge by two soft, drifting lights.
 * One shader pass: flat surface, two stretched gaussian blobs, then dither against banding.
 */
const effect = Skia.RuntimeEffect.Make(`
uniform float2 size;
uniform float time;
uniform float bloom;
uniform float4 surface;
uniform float4 lightA;
uniform float4 lightB;

float glow(float2 uv, float2 center, float2 spread) {
  float2 d = (uv - center) / spread;
  return exp(-dot(d, d));
}

half4 main(float2 xy) {
  float2 uv = xy / size;
  float lift = 1.0 + 0.35 * bloom;
  float a = glow(uv, float2(0.3 + 0.14 * sin(time * 0.31), 1.26), float2(0.42, 0.62 * lift));
  float b = glow(uv, float2(0.72 + 0.14 * sin(time * 0.23 + 2.0), 1.26), float2(0.38, 0.55 * lift));
  float3 color = surface.rgb;
  color = mix(color, lightA.rgb, a * lightA.a);
  color = mix(color, lightB.rgb, b * lightB.a);
  float noise = fract(sin(dot(xy, float2(12.9898, 78.233))) * 43758.5453);
  color += (noise - 0.5) / 255.0;
  return half4(half3(color), 1.0);
}
`)!;

const rgba = (hex: string, alpha = 1) => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
  alpha,
];

const surface = rgba('#7E1838');
const lightA = rgba('#F0587A', 0.9);
const lightB = rgba('#FF9466', 0.75);

type Props = {
  /** 0 at rest, 1 while pressed: the lights swell upward. */
  pressed?: SharedValue<number>;
};

/** Fills its parent. Drifts only while the screen is focused and Reduce Motion is off. */
export function Halo({ pressed }: Props) {
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const size = useSharedValue({ width: 0, height: 0 });
  // Start partway in so the two lights are apart on first paint.
  const time = useSharedValue(4);

  const clock = useFrameCallback((frame) => {
    time.set(time.get() + (frame.timeSincePreviousFrame ?? 16) / 1000);
  }, false);

  useEffect(() => {
    clock.setActive(focused && !reduceMotion);
  }, [clock, focused, reduceMotion]);

  const uniforms = useDerivedValue(() => {
    const { width, height } = size.get();
    return {
      size: [Math.max(width, 1), Math.max(height, 1)],
      time: time.get(),
      bloom: pressed?.get() ?? 0,
      surface,
      lightA,
      lightB,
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
