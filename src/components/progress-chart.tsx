import { Canvas, Group, Line, LinearGradient, RoundedRect, vec } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import {
  Easing,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { hex, spacing, useColors } from '@/constants/theme';
import type { Point } from '@/lib/progress';

const HEIGHT = 210;
const AXIS = 36;
const LABELS = 34;
const GRID_LINES = 4;

type Props = {
  points: Point[];
  bounds: { start: number; end: number };
  /** Formats an axis value: "120", "1:30". */
  formatAxis: (value: number) => string;
  /** The point under the finger while scrubbing, or null. */
  onSelect: (point: Point | null) => void;
  /** Tapping a bar. Left out where a bar has nothing to open. */
  onOpen?: (point: Point) => void;
};

/** 0, 30, 60, 90, 120: a round step that fits the highest value in four lines. */
function niceMax(value: number): number {
  if (value <= 0) return GRID_LINES;
  const rough = (value * 1.08) / GRID_LINES;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * power).find((s) => s >= rough)!;
  return step * GRID_LINES;
}

/**
 * Bars placed by date, such as one per workout. Drag across to inspect a bar; tap one to open it.
 * Bars grow in from the baseline whenever the data changes.
 */
export function ProgressChart({ points, bounds, formatAxis, onSelect, onOpen }: Props) {
  const c = useColors();
  const grid = hex[useColorScheme() === 'dark' ? 'dark' : 'light'].separator;
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const plot = Math.max(width - AXIS, 1);
  const top = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const span = bounds.end - bounds.start;
  const barWidth = Math.max(4, Math.min(12, (plot / Math.max(points.length, 1)) * 0.5));
  const xs = points.map((p) => AXIS + ((p.at - bounds.start) / span) * (plot - barWidth) + barWidth / 2);

  const grow = useSharedValue(0);
  const selected = useSharedValue(-1);
  const dataKey = `${bounds.start}:${points.map((p) => `${p.workout_id}${p.value}`).join()}`;

  useEffect(() => {
    selected.set(-1);
    grow.set(0);
    grow.set(reduceMotion ? 1 : withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) }));
  }, [dataKey, reduceMotion, grow, selected]);

  const select = (index: number) => {
    Haptics.selectionAsync();
    onSelect(index >= 0 ? points[index] : null);
  };
  const clear = () => onSelect(null);
  const open = (index: number) => onOpen?.(points[index]);

  const nearest = (x: number) => {
    'worklet';
    let best = -1;
    let distance = Infinity;
    for (let i = 0; i < xs.length; i++) {
      const d = Math.abs(xs[i] - x);
      if (d < distance) {
        distance = d;
        best = i;
      }
    }
    return best;
  };

  const pan = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onActivate: (e) => {
      'worklet';
      const i = nearest(e.x);
      selected.set(i);
      scheduleOnRN(select, i);
    },
    onUpdate: (e) => {
      'worklet';
      const i = nearest(e.x);
      if (i !== selected.get()) {
        selected.set(i);
        scheduleOnRN(select, i);
      }
    },
    onFinalize: () => {
      'worklet';
      if (selected.get() === -1) return;
      selected.set(-1);
      scheduleOnRN(clear);
    },
  });
  const tap = useTapGesture({
    onActivate: (e) => {
      'worklet';
      const i = nearest(e.x);
      if (i >= 0 && Math.abs(xs[i] - e.x) < 28) scheduleOnRN(open, i);
    },
  });
  const gestures = useExclusiveGestures(pan, tap);

  const plotHeight = HEIGHT - LABELS;
  const baseline = plotHeight;
  const transform = useDerivedValue(() => [
    { translateY: baseline },
    { scaleY: grow.get() },
    { translateY: -baseline },
  ]);

  const ticks = Array.from({ length: GRID_LINES + 1 }, (_, i) => (top / GRID_LINES) * i);
  // The window ends at tomorrow's midnight; the last label is today.
  const lastDay = bounds.end - 24 * 60 * 60 * 1000;
  const dateTicks = Array.from({ length: 5 }, (_, i) => bounds.start + ((lastDay - bounds.start) * i) / 4);
  const dateFormat =
    span > 60 * 24 * 60 * 60 * 1000
      ? { month: 'short' as const }
      : { day: 'numeric' as const, month: 'short' as const };

  return (
    <GestureDetector gesture={gestures}>
      <View style={styles.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Canvas style={StyleSheet.absoluteFill}>
            {ticks.map((t) => {
              const y = plotHeight - (t / top) * (plotHeight - spacing.sm);
              return (
                <Line
                  key={t}
                  p1={vec(AXIS, y)}
                  p2={vec(width, y)}
                  color={grid}
                  strokeWidth={StyleSheet.hairlineWidth * 2}
                />
              );
            })}
            <Group transform={transform}>
              {points.map((p, i) => (
                <Bar
                  colors={[c.accentBright, c.accentFill]}
                  key={p.workout_id}
                  index={i}
                  x={xs[i] - barWidth / 2}
                  width={barWidth}
                  height={(p.value / top) * (plotHeight - spacing.sm)}
                  baseline={baseline}
                  selected={selected}
                />
              ))}
            </Group>
          </Canvas>
        )}
        {ticks.map((t) => (
          <Text
            key={t}
            style={[
              styles.axis,
              { color: c.textSecondary, top: plotHeight - (t / top) * (plotHeight - spacing.sm) - 8 },
            ]}>
            {formatAxis(t)}
          </Text>
        ))}
        <View style={[styles.dates, { left: AXIS }]}>
          {dateTicks.map((t, i) => (
            <Text key={i} style={[styles.date, { color: c.textSecondary }]}>
              {new Date(t).toLocaleDateString(undefined, dateFormat)}
            </Text>
          ))}
        </View>
      </View>
    </GestureDetector>
  );
}

function Bar({
  colors,
  index,
  x,
  width,
  height,
  baseline,
  selected,
}: {
  colors: string[];
  index: number;
  x: number;
  width: number;
  height: number;
  baseline: number;
  selected: SharedValue<number>;
}) {
  // While scrubbing, every other bar steps back.
  const opacity = useDerivedValue(() => (selected.get() === -1 || selected.get() === index ? 1 : 0.3));
  const h = Math.max(height, width);
  return (
    <RoundedRect x={x} y={baseline - h} width={width} height={h} r={width / 2} opacity={opacity}>
      <LinearGradient start={vec(0, baseline - h)} end={vec(0, baseline)} colors={colors} />
    </RoundedRect>
  );
}

const styles = StyleSheet.create({
  wrap: { height: HEIGHT },
  axis: {
    position: 'absolute',
    left: 0,
    width: AXIS - spacing.sm,
    fontSize: 12,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  dates: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    height: LABELS - spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  date: { fontSize: 12, fontWeight: '600' },
});
