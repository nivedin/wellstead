import { Canvas, Circle, Line, Path, vec } from '@shopify/react-native-skia';
import { useState } from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';

import { hex, spacing, useColors } from '@/constants/theme';

const HEIGHT = 180;
const AXIS = 44;
const LABELS = 28;
const PLOT = HEIGHT - LABELS;
const INSET = 8;

type Point = { at: number; value: number };

const dateLabel = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** A line through `points` (oldest first, at least two), scaled to their range so small changes show. */
export function WeightChart({ points }: { points: Point[] }) {
  const c = useColors();
  const colors = hex[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [width, setWidth] = useState(0);

  const values = points.map((p) => p.value);
  const bottom = Math.floor(Math.min(...values));
  const top = Math.max(Math.ceil(Math.max(...values)), bottom + 1);
  const first = points[0].at;
  const last = points[points.length - 1].at;

  const y = (value: number) => INSET + (1 - (value - bottom) / (top - bottom)) * (PLOT - INSET * 2);
  const x = (at: number) => AXIS + ((at - first) / (last - first)) * (width - AXIS - INSET);
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(p.at)} ${y(p.value)}`).join(' ');
  const ticks = [top, (top + bottom) / 2, bottom];

  return (
    <View style={styles.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <Canvas style={StyleSheet.absoluteFill}>
          {ticks.map((tick) => (
            <Line
              key={tick}
              p1={vec(AXIS, y(tick))}
              p2={vec(width, y(tick))}
              color={colors.separator}
              strokeWidth={StyleSheet.hairlineWidth * 2}
            />
          ))}
          <Path path={line} style="stroke" strokeWidth={2.5} strokeJoin="round" strokeCap="round" color={c.accent} />
          <Circle cx={x(last)} cy={y(values[values.length - 1])} r={4.5} color={c.accent} />
        </Canvas>
      )}
      {ticks.map((tick) => (
        // Placed against the grid lines, so they keep their size; written as the rows write weights.
        <Text
          key={tick}
          allowFontScaling={false}
          style={[styles.axis, { top: y(tick) - 9, color: c.textSecondary }]}>
          {String(tick)}
        </Text>
      ))}
      <View style={styles.dates}>
        <Text allowFontScaling={false} style={[styles.date, { color: c.textSecondary }]}>
          {dateLabel(first)}
        </Text>
        <Text allowFontScaling={false} style={[styles.date, { color: c.textSecondary }]}>
          {dateLabel(last)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: HEIGHT },
  axis: { position: 'absolute', left: 0, width: AXIS - spacing.sm, fontSize: 12, fontVariant: ['tabular-nums'] },
  dates: {
    position: 'absolute',
    left: AXIS,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  date: { fontSize: 12 },
});
