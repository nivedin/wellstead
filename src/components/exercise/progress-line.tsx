import { Canvas, Circle, Group, Line, LinearGradient, Path, Skia, vec } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { Easing, useDerivedValue, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { hex, spacing, useColors } from '@/constants/theme';
import { rangeTicks } from '@/lib/axis';
import type { Point } from '@/lib/progress';

const HEIGHT = 190;
const LABELS = 24;
/** Room on the right for the axis values. */
const AXIS = 40;
const TOP = 10;

type Props = {
  points: Point[];
  bounds: { start: number; end: number };
  formatAxis: (value: number) => string;
  /** The point under the finger while scrubbing, or null. */
  onSelect: (point: Point | null) => void;
  /** Tapping a point. */
  onOpen: (point: Point) => void;
};

/**
 * One value per workout as a line over a soft fill, the best ringed and the latest a dot. Drag across
 * to read a workout; tap one to open it. The line draws in whenever the data changes.
 */
export function ProgressLine({ points, bounds, formatAxis, onSelect, onOpen }: Props) {
  const c = useColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const page = hex[scheme].background;
  const grid = hex[scheme].grid;
  const accent = c.accent as string;
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);

  const plot = Math.max(width - AXIS, 1);
  const bottom = HEIGHT - LABELS;
  const values = points.map((p) => p.value);
  const ticks = values.length > 0 ? rangeTicks(Math.min(...values), Math.max(...values)) : [];
  const low = ticks[0] ?? 0;
  const high = ticks.at(-1) ?? 1;
  const span = bounds.end - bounds.start;
  const xs = points.map((p) => ((p.at - bounds.start) / span) * plot);
  const ys = points.map((p) => TOP + ((high - p.value) / (high - low || 1)) * (bottom - TOP));
  let best = 0;
  values.forEach((v, i) => {
    if (v > values[best]) best = i;
  });
  const last = points.length - 1;

  const { line, area } = useMemo(() => {
    const lineBuilder = Skia.PathBuilder.Make();
    const areaBuilder = Skia.PathBuilder.Make();
    xs.forEach((x, i) => {
      if (i === 0) {
        lineBuilder.moveTo(x, ys[i]);
        areaBuilder.moveTo(x, ys[i]);
      } else {
        lineBuilder.lineTo(x, ys[i]);
        areaBuilder.lineTo(x, ys[i]);
      }
    });
    if (xs.length > 0) areaBuilder.lineTo(xs[last], bottom).lineTo(xs[0], bottom).close();
    return { line: lineBuilder.build(), area: areaBuilder.build() };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- xs and ys follow from these
  }, [points, width, low, high]);

  const drawn = useSharedValue(0);
  const selected = useSharedValue(-1);
  const dataKey = `${bounds.start}:${points.map((p) => `${p.workout_id}${p.value}`).join()}`;
  useEffect(() => {
    selected.set(-1);
    drawn.set(0);
    drawn.set(reduceMotion ? 1 : withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [dataKey, reduceMotion, drawn, selected]);

  const select = (index: number) => {
    Haptics.selectionAsync();
    onSelect(index >= 0 ? points[index] : null);
  };
  const clear = () => onSelect(null);
  const open = (index: number) => onOpen(points[index]);

  const nearest = (x: number) => {
    'worklet';
    let found = -1;
    let distance = Infinity;
    for (let i = 0; i < xs.length; i++) {
      const d = Math.abs(xs[i] - x);
      if (d < distance) {
        distance = d;
        found = i;
      }
    }
    return found;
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

  const scrubX = useDerivedValue(() => (selected.get() >= 0 ? xs[selected.get()] : -100));
  const scrubY = useDerivedValue(() => (selected.get() >= 0 ? ys[selected.get()] : -100));
  const scrubFrom = useDerivedValue(() => vec(scrubX.get(), TOP));
  const scrubTo = useDerivedValue(() => vec(scrubX.get(), bottom));
  const marks = useDerivedValue(() => (selected.get() >= 0 ? 0.35 : drawn.get() >= 0.98 ? 1 : 0));

  // The window ends at tomorrow's midnight; the last label is today.
  const lastDay = bounds.end - 24 * 60 * 60 * 1000;
  const dateTicks = Array.from({ length: 4 }, (_, i) => bounds.start + ((lastDay - bounds.start) * i) / 3);
  const dateFormat =
    (lastDay - bounds.start) / 3 > 31 * 24 * 60 * 60 * 1000
      ? { month: 'short' as const }
      : { day: 'numeric' as const, month: 'short' as const };

  return (
    <GestureDetector gesture={gestures}>
      <View style={styles.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Canvas style={StyleSheet.absoluteFill}>
            {ticks.map((t) => {
              const y = TOP + ((high - t) / (high - low || 1)) * (bottom - TOP);
              return <Line key={t} p1={vec(0, y)} p2={vec(plot, y)} color={grid} strokeWidth={1} />;
            })}
            {points.length > 1 && (
              <Group opacity={drawn}>
                <Path path={area}>
                  <LinearGradient
                    start={vec(0, TOP)}
                    end={vec(0, bottom)}
                    colors={[withAlpha(accent, 0.3), withAlpha(accent, 0)]}
                  />
                </Path>
              </Group>
            )}
            {points.length > 1 && (
              <Path
                path={line}
                style="stroke"
                strokeWidth={2}
                strokeJoin="round"
                strokeCap="round"
                color={accent}
                end={drawn}
              />
            )}
            <Line p1={scrubFrom} p2={scrubTo} color={withAlpha(hex[scheme].text, 0.4)} strokeWidth={1} />
            {points.length > 0 && (
              <Group opacity={marks}>
                <Circle cx={xs[last]} cy={ys[last]} r={5} color={page} />
                <Circle cx={xs[last]} cy={ys[last]} r={4} color={accent} />
                {best !== last && (
                  <>
                    <Circle cx={xs[best]} cy={ys[best]} r={5} color={page} />
                    <Circle cx={xs[best]} cy={ys[best]} r={5} color={accent} style="stroke" strokeWidth={2} />
                  </>
                )}
              </Group>
            )}
            <Circle cx={scrubX} cy={scrubY} r={6} color={page} />
            <Circle cx={scrubX} cy={scrubY} r={5} color={hex[scheme].text} />
          </Canvas>
        )}
        {ticks.map((t) => (
          <Text
            key={t}
            allowFontScaling={false}
            style={[
              styles.axis,
              { color: c.textSecondary, top: TOP + ((high - t) / (high - low || 1)) * (bottom - TOP) - 8 },
            ]}>
            {formatAxis(t)}
          </Text>
        ))}
        <View style={[styles.dates, { right: AXIS }]}>
          {dateTicks.map((t, i) => (
            <Text key={i} allowFontScaling={false} style={[styles.date, { color: c.textSecondary }]}>
              {new Date(t).toLocaleDateString(undefined, dateFormat)}
            </Text>
          ))}
        </View>
      </View>
    </GestureDetector>
  );
}

/** A hex colour at `alpha`, as Skia takes it. */
function withAlpha(color: string, alpha: number) {
  if (!color.startsWith('#')) return color;
  const base = color.slice(1, 7);
  return `#${base}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  wrap: { height: HEIGHT },
  axis: {
    position: 'absolute',
    right: 0,
    width: AXIS - spacing.sm,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  dates: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: LABELS - 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  date: { fontSize: 12 },
});
