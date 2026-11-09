import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { useEffect, useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Easing,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

/** The app icon's ring, drawn from its lower cap clockwise round to its upper one. */
const FROM = -17;
/** How much of the circle the ring covers before it closes. */
export const OPEN = 312.4 / 360;
/** Stroke to outer diameter, as in the icon. */
const STROKE = 0.138;

type Props = {
  size: number;
  color: string;
  /** 0 to 1: the gap closes. */
  close?: SharedValue<number>;
  /** Draws the ring in on first show. */
  drawIn?: boolean;
  /** In the ring's middle; the icon's dumbbell when left out. */
  children?: ReactNode;
};

/** The app's mark at any size: a ring, open at the top right, round a dumbbell or whatever it holds. */
export function BrandMark({ size, color, close, drawIn = false, children }: Props) {
  const reduceMotion = useReducedMotion();
  const drawn = useSharedValue(drawIn && !reduceMotion ? 0 : 1);

  useEffect(() => {
    drawn.set(withTiming(1, { duration: 900, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
  }, [drawn]);

  const stroke = size * STROKE;
  // Just under a full turn: from an angle off the quarter marks, Skia can reduce 360° to a single point.
  const ring = useMemo(
    () =>
      Skia.PathBuilder.Make()
        .addArc({ x: stroke / 2, y: stroke / 2, width: size - stroke, height: size - stroke }, FROM, 359.9)
        .build(),
    [size, stroke],
  );
  const end = useDerivedValue(() => OPEN * drawn.get() + (1 - OPEN) * (close?.get() ?? 0));

  return (
    <View style={{ width: size, height: size }}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Path path={ring} style="stroke" strokeWidth={stroke} strokeCap="round" color={color} start={0} end={end} />
      </Canvas>
      <View style={[StyleSheet.absoluteFill, styles.middle]}>{children ?? <Dumbbell size={size} color={color} />}</View>
    </View>
  );
}

/**
 * The icon's dumbbell, for a ring `size` across. Measured off the icon, whose ring is 580 across:
 * each plate pair, then the bar between them.
 */
export function Dumbbell({ size, color }: { size: number; color: string }) {
  const k = size / 580;
  const plate = (width: number, height: number, round: number) => ({
    width: width * k,
    height: height * k,
    borderRadius: round * k,
    backgroundColor: color,
  });
  return (
    <View style={styles.dumbbell}>
      <View style={plate(38, 128, 12)} />
      <View style={[plate(56, 197, 16), { marginLeft: 8 * k }]} />
      <View style={plate(124, 50, 0)} />
      <View style={[plate(56, 197, 16), { marginRight: 8 * k }]} />
      <View style={plate(38, 128, 12)} />
    </View>
  );
}

const styles = StyleSheet.create({
  middle: { alignItems: 'center', justifyContent: 'center' },
  dumbbell: { flexDirection: 'row', alignItems: 'center' },
});
