import { Canvas, Circle, Path } from '@shopify/react-native-skia';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

/** Room for the dot at the line's end. */
const INSET = 4;

type Point = { at: number; value: number };

/**
 * A small line through `points` (oldest first), placed in time from `start` to `end` and scaled to
 * their own range, with a dot on the last. Skia draws `color`, so it's plain hex.
 */
export function Sparkline({
  points,
  start,
  end,
  color,
  height,
}: {
  points: Point[];
  start: number;
  end: number;
  color: string;
  height: number;
}) {
  const [width, setWidth] = useState(0);
  const values = points.map((p) => p.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const x = (at: number) => INSET + ((at - start) / Math.max(1, end - start)) * (width - INSET * 2);
  const y = (value: number) =>
    high === low ? height / 2 : INSET + (1 - (value - low) / (high - low)) * (height - INSET * 2);
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(p.at)} ${y(p.value)}`).join(' ');
  const last = points.at(-1);

  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && last && (
        <Canvas style={StyleSheet.absoluteFill}>
          <Path path={line} style="stroke" strokeWidth={2} strokeJoin="round" strokeCap="round" color={color} />
          <Circle cx={x(last.at)} cy={y(last.value)} r={3} color={color} />
        </Canvas>
      )}
    </View>
  );
}
