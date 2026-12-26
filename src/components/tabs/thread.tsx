import { Canvas, Circle, LinearGradient, Path, vec } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { threadOf, type Point } from '@/lib/tabs/thread';

/** The light round its end reaches this far out of the line's own box. */
const PAST = 4;

type Props = {
  /** Oldest first, placed in time from `start` to `end`. */
  points: Point[];
  start: number;
  end: number;
  width: number;
  height: number;
  /** It has gone up: drawn in the accent. */
  up?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** A line that brightens towards now, and ends in a bright point. */
export function Thread({ points, start, end, width, height, up, style }: Props) {
  const c = useColors();
  const { dark, ink } = usePaper();
  const line = useMemo(() => threadOf(points, start, end, width, height), [points, start, end, width, height]);
  // Skia takes plain hex, and `useColors()` has the accent in it.
  const tone = up ? c.accent : dark ? '#FFFFFF' : '#34343C';
  const strong = up ? 'FF' : dark ? '9E' : 'C7';
  const bright = up ? (dark ? c.accentPale : c.gradient.left) : ink;
  return (
    <View pointerEvents="none" style={[{ width, height }, style]}>
      <Canvas style={[styles.canvas, { width: width + 2 * PAST, height: height + 2 * PAST }]}>
        <Path path={line.path} transform={[{ translateX: PAST }, { translateY: PAST }]} style="stroke" strokeWidth={2.5} strokeCap="round">
          <LinearGradient start={vec(0, 0)} end={vec(width, 0)} colors={[`${tone}1A`, `${tone}${strong}`]} />
        </Path>
        <Circle cx={line.end.x + PAST} cy={line.end.y + PAST} r={8} color={tone} opacity={0.2} />
        <Circle cx={line.end.x + PAST} cy={line.end.y + PAST} r={3.8} color={bright} />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { position: 'absolute', left: -PAST, top: -PAST },
});
