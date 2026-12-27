import { Canvas, Group } from '@shopify/react-native-skia';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { STAGE } from '@/lib/one/camera';
import type { Fade, Handover } from '@/lib/one/handover';
import type { Fit } from '@/lib/one/scenes';

/** How a scene comes in and goes. `into` is null for the one that's there when the page opens. */
export type Passing = { into: Handover | null; out: Handover | null };

/** A fade in its own time. Reduce Motion asks for less movement, not for no fading. */
export const fadeTo = (value: number, { wait, ms }: Fade, easing = Easing.linear) =>
  withDelay(Math.max(0, wait), withTiming(value, { duration: ms, easing, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never);

/**
 * How much of a canvas shows. Never quite none: iOS holds the whole app for a second when one that's drawn to while it
 * can't be seen starts to be.
 */
export const showing = (opacity: number) => {
  'worklet';
  return { opacity: Math.max(0.004, opacity) };
};

/** A scene's own light, and its number's. */
export function usePassing({ into, out }: Passing): { scene: SharedValue<number>; number: SharedValue<number> } {
  const scene = useSharedValue(into ? 0 : 1);
  const number = useSharedValue(into ? 0 : 1);
  useEffect(() => {
    if (out) {
      scene.set(fadeTo(0, out.out.scene));
      number.set(fadeTo(0, out.out.number));
    } else if (into) {
      scene.set(fadeTo(1, into.into.scene));
      number.set(fadeTo(1, into.into.number));
    }
  }, [into, out, scene, number]);
  return { scene, number };
}

/**
 * Changes once, a little after the scene appears, for a canvas to draw itself again: on iOS one in a page that's still
 * sliding in loses its first frame, and a still one has no second.
 */
export function useBeat(): SharedValue<number> {
  const beat = useSharedValue(0);
  useEffect(() => {
    beat.set(withDelay(600, withTiming(1, { duration: 0 })));
  }, [beat]);
  return beat;
}

/** Part of the stage to draw on, as wide as the screen, from `top` to `foot`. What's in it is placed on the stage. */
export function Sheet({ fit, top = 0, foot = STAGE.height, children }: { fit: Fit; top?: number; foot?: number; children: ReactNode }) {
  const { k, x, y } = fit;
  // On whole points, so its pixels are the screen's.
  const from = Math.floor(y + top * k);
  return (
    <Canvas colorSpace="srgb" style={[styles.sheet, { top: from, height: Math.ceil((foot - top) * k) }]}>
      <Group transform={[{ translateX: x }, { translateY: y - from }, { scale: k }]}>{children}</Group>
    </Canvas>
  );
}

/** The pictures are drawn a touch larger than they were rendered, about the bar. */
export const CLOSER = [
  { translateX: 195 },
  { translateY: 322 },
  { scale: 1.013 },
  { translateX: -195 },
  { translateY: -322 },
];

/** A soft pool of light behind the number, or the one round the bar while it glows, in its colour, `warm`: "#RRGGBB". */
export function Air({ fit, dark, warm }: { fit: Fit; dark: boolean; warm?: string }) {
  const px = (v: number) => `${v * fit.k}px`;
  const at = (y: number) => `at ${fit.x + (STAGE.width / 2) * fit.k}px ${fit.y + y * fit.k}px`;
  const tint = (alpha: number) => `${warm}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;
  const light = warm
    ? `radial-gradient(${px(330)} ${px(250)} ${at(326)}, ${tint(dark ? 0.24 : 0.13)}, ${tint(dark ? 0.07 : 0.04)} 50%, ${tint(0)} 76%)`
    : dark
      ? `radial-gradient(${px(300)} ${px(230)} ${at(240)}, rgba(255, 255, 255, 0.085), rgba(255, 255, 255, 0.03) 48%, rgba(255, 255, 255, 0) 74%)`
      : `radial-gradient(${px(330)} ${px(260)} ${at(240)}, rgba(255, 255, 255, 1), rgba(255, 255, 255, 0) 76%)`;
  return <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: light }]} />;
}

/** One breath, in and out. */
const BREATH = 4300;

/** Lets the body breathe: it grows by so little from its foot, at `foot` on the stage, that only stillness would show. */
export function Breathing({ fit, foot, by, children }: { fit: Fit; foot: number; by: number; children: ReactNode }) {
  const still = useReducedMotion();
  const breath = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    breath.set(withRepeat(withTiming(1, { duration: BREATH / 2, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [still, breath]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 + 2 * by * breath.get() }] }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: `50% ${fit.y + foot * fit.k}px` }, style]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ sheet: { position: 'absolute', left: 0, right: 0 } });
