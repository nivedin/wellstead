import { Canvas, Circle, Group, LinearGradient, Path, Rect, vec } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { ReduceMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { TAP } from '@/components/body/body-view';
import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { fadeIn } from '@/lib/motion';
import { nearest, startsOver, threadOf, type Point } from '@/lib/tabs/thread';

import { words } from './parts';

/** The light round a point at its very start reaches this far out of the line's own box. */
const PAST = 6;
/** A finger that rests on it so long means to read it: one on its way to scroll the page doesn't. */
const RESTS = 130;
/** A tap this near a point is on it. */
const TOUCHES = 28;
/** How long another one's line takes to come in, in ms. */
const COMES = 260;

type Props = {
  /** Whose line it is: another one's fades in where it was. */
  of?: string;
  /** Oldest first. */
  points: Point[];
  width: number;
  height: number;
  /** The least it's drawn as having changed by, as a share of it. */
  least: number;
  /** It has gone up: drawn in the accent. */
  up?: boolean;
  /** With a dot for each day. */
  dots?: boolean;
  /** What it started at. */
  from: string;
  /** The day a finger's on, and which came to be: null for none. */
  read: number | null;
  onRead: (i: number | null) => void;
  /** Opens what a day of it was: a quick tap on it does. */
  onOpen?: (i: number) => void;
  /** What it's of, and what a day of it says, aloud. */
  label: string;
  say: (i: number) => string;
  style?: StyleProp<ViewStyle>;
};

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** A line that brightens towards now, and ends in a bright point. A finger along it reads each of its days. */
export function Thread({ of, points, width, height, least, up, dots, from, read, onRead, onOpen, label, say, style }: Props) {
  const c = useColors();
  const { dark, ink, dim, page } = usePaper();
  const line = useMemo(() => threadOf(points, width, height, least), [points, width, height, least]);
  const last = points.length - 1;
  const end = line.at[last];
  const finger = read === null ? undefined : line.at[read];
  // Skia takes plain hex, and `useColors()` has the accent in it.
  const tone = up ? c.accent : dark ? '#FFFFFF' : '#34343C';
  const strong = up ? 1 : dark ? 0.62 : 0.78;
  const shade = (share: number) => tone + Math.round(share * strong * 255).toString(16).padStart(2, '0');
  const bright = up ? (dark ? c.accentPale : c.accentEnd) : ink;

  // It fades as it's drawn. On iOS a drawing in a view that's gone holds the whole app up for as much as a second.
  const shown = useSharedValue(1);
  const was = useRef(of);
  useLayoutEffect(() => {
    if (was.current === of) return;
    was.current = of;
    shown.set(0);
    shown.set(withTiming(1, { duration: COMES, reduceMotion: ReduceMotion.Never }));
  }, [of, shown]);

  const on = useRef<number | null>(null);
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(resting.current), []);
  const put = (i: number | null) => {
    if (i === on.current) return;
    on.current = i;
    if (i !== null) Haptics.selectionAsync();
    onRead(i);
  };
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-5, 5],
    failOffsetY: [-10, 10],
    onBegin: ({ x }) => {
      clearTimeout(resting.current);
      resting.current = setTimeout(() => put(nearest(line.at, x)), RESTS);
    },
    onActivate: ({ x }) => {
      clearTimeout(resting.current);
      put(nearest(line.at, x));
    },
    onUpdate: ({ x }) => put(nearest(line.at, x)),
    onFinalize: () => {
      clearTimeout(resting.current);
      put(null);
    },
  });
  const tap = useTapGesture({
    runOnJS: true,
    enabled: onOpen !== undefined,
    maxDuration: RESTS,
    maxDistance: TAP,
    onActivate: ({ x }) => {
      const i = nearest(line.at, x);
      if (Math.abs(line.at[i].x - x) < TOUCHES) onOpen?.(i);
    },
  });
  const hand = useExclusiveGestures(pan, tap);

  return (
    <View style={[{ width }, style]}>
      <GestureDetector gesture={hand}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text: say(read ?? last) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, ...(onOpen ? [{ name: 'activate' }] : [])]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) => {
            if (actionName === 'activate') onOpen?.(read ?? last);
            else onRead(Math.min(last, Math.max(0, (read ?? last) + (actionName === 'increment' ? 1 : -1))));
          }}
          style={{ width, height }}>
          <Canvas style={[styles.canvas, { width: width + 2 * PAST, height }]}>
            <Group opacity={shown} transform={[{ translateX: PAST }]}>
              <Path path={line.path} style="stroke" strokeWidth={2.5} strokeCap="round">
                <LinearGradient start={vec(0, 0)} end={vec(width, 0)} colors={[shade(0.28), up ? c.accentEnd : shade(1)]} />
              </Path>
              {dots &&
                line.at.slice(0, -1).map(({ x, y }, i) => (
                  <Group key={i}>
                    <Circle cx={x} cy={y} r={4} color={page} />
                    <Circle cx={x} cy={y} r={2.8} color={shade(0.45 + (0.4 * i) / points.length)} />
                  </Group>
                ))}
              {finger ? (
                <Group color={ink}>
                  <Rect x={finger.x - 0.5} y={0} width={1} height={height} opacity={0.5} />
                  <Circle cx={finger.x} cy={finger.y} r={9} opacity={0.25} />
                  <Circle cx={finger.x} cy={finger.y} r={5} color={bright} />
                </Group>
              ) : (
                <>
                  <Circle cx={end.x} cy={end.y} r={9} color={tone} opacity={0.22} />
                  <Circle cx={end.x} cy={end.y} r={4.5} color={bright} />
                </>
              )}
            </Group>
          </Canvas>
          {points.length > 1 && (
            <Animated.Text
              key={of}
              entering={fadeIn(COMES)}
              allowFontScaling={false}
              style={[words.small, styles.from, { bottom: height - startsOver(line.at), color: dim }]}>
              {from}
            </Animated.Text>
          )}
        </View>
      </GestureDetector>
      {points.length > 1 && (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.ends}>
          <Text maxFontSizeMultiplier={1.3} style={[words.small, { color: dim }]}>
            {day(points[0].at)}
          </Text>
          <Text maxFontSizeMultiplier={1.3} style={[words.small, { color: dim }]}>
            {day(points[last].at)}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { position: 'absolute', left: -PAST, top: 0, pointerEvents: 'none' },
  from: { position: 'absolute', left: 1 },
  ends: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
});
