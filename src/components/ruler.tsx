import {
  Canvas,
  Group,
  LinearGradient,
  Mask,
  Path,
  Rect,
  RoundedRect,
  Skia,
  Text,
  matchFont,
  vec,
} from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { StyleSheet, View, type ScrollView } from 'react-native';
import Animated, {
  useAnimatedRef,
  useAnimatedScrollHandler,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** Between one tick and the next. */
const GAP = 10;
/** Ticks to a numbered one. */
const EVERY = 10;
const TURN = GAP * EVERY;
const HEIGHT = 72;
const TOP = 6;
const TICK = { numbered: 30, half: 21, other: 13 };
const NEEDLE = 44;
const NUMERAL = 13;
/** The least time between two ticks felt: a flick passes a hundred a second. */
const TICK_MS = 45;

const font = matchFont({
  fontFamily: process.env.EXPO_OS === 'ios' ? 'Helvetica Neue' : 'sans-serif',
  fontSize: NUMERAL,
  fontWeight: '600',
});
const DIGIT = font.measureText('0').width;

type Props = {
  label: string;
  /** What a screen reader reads as the value. */
  value: string;
  /** How wide it is: known before it's drawn, so it's whole from its first frame. */
  width: number;
  /** The whole numbers at the first tick and the last, with `EVERY` ticks from one to the next. */
  from: number;
  to: number;
  /** The tick it opens on, counted from the first. */
  start: number;
  /** The value under the needle while it moves, in ticks from zero, for a reading that follows it. */
  live: SharedValue<number>;
  /** The tick it was let go on, and the one it came to rest on. */
  onChange: (tick: number) => void;
  color: string;
};

/**
 * A ruler dragged under a fixed needle, a tick for each tenth, that runs on when flicked and
 * ticks in the hand as it goes. Drawn in one pass: a turn of ticks slides by and comes round
 * again, so its length costs nothing.
 */
export function Ruler({ label, value, width, from, to, start, live, onChange, color }: Props) {
  const [opened] = useState(start);
  const scroll = useAnimatedRef<ScrollView>();
  const last = (to - from) * EVERY;
  const x = useSharedValue(opened * GAP);
  const felt = useSharedValue(0);

  const tick = (numbered: boolean) => {
    if (numbered) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    else Haptics.selectionAsync();
  };

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      x.set(e.contentOffset.x);
      const next = from * EVERY + Math.min(last, Math.max(0, Math.round(e.contentOffset.x / GAP)));
      if (next === live.get()) return;
      live.set(next);
      const now = Date.now();
      if (now - felt.get() < TICK_MS) return;
      felt.set(now);
      scheduleOnRN(tick, next % EVERY === 0);
    },
    onEndDrag: () => scheduleOnRN(onChange, live.get() - from * EVERY),
    onMomentumEnd: () => scheduleOnRN(onChange, live.get() - from * EVERY),
  });

  // One turn of ticks either side of the needle and a turn to spare, to slide by and come round.
  const ticks = useMemo(() => {
    const reach = (Math.ceil(width / 2 / TURN) + 1) * EVERY;
    const paths = { numbered: Skia.PathBuilder.Make(), half: Skia.PathBuilder.Make(), other: Skia.PathBuilder.Make() };
    for (let i = -reach; i <= reach; i++) {
      const kind = i % EVERY === 0 ? 'numbered' : i % (EVERY / 2) === 0 ? 'half' : 'other';
      paths[kind].moveTo(i * GAP, TOP).lineTo(i * GAP, TOP + TICK[kind]);
    }
    return { numbered: paths.numbered.build(), half: paths.half.build(), other: paths.other.build() };
  }, [width]);
  const slide = useDerivedValue(() => [{ translateX: width / 2 - (x.get() % TURN) }]);
  // Nothing before the first tick or after the last.
  const within = useDerivedValue(() => ({ x: width / 2 - x.get() - 2, y: 0, width: last * GAP + 4, height: HEIGHT }));
  const numerals = Math.ceil(width / TURN) + 2;
  /** The numbered tick the leftmost numeral is on. */
  const first = useDerivedValue(() => Math.floor(x.get() / TURN) - Math.floor(numerals / 2));

  const step = (by: number) => {
    const next = Math.min(last, Math.max(0, live.get() - from * EVERY + by * EVERY));
    scroll.current?.scrollTo({ x: next * GAP });
    onChange(next);
  };

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={[styles.ruler, { width }]}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Mask
          mask={
            <Rect x={0} y={0} width={width} height={HEIGHT}>
              <LinearGradient
                start={vec(0, 0)}
                end={vec(width, 0)}
                colors={['transparent', 'white', 'white', 'transparent']}
                positions={[0, 0.3, 0.7, 1]}
              />
            </Rect>
          }>
          <Group clip={within}>
            <Group transform={slide} style="stroke" strokeWidth={2} strokeCap="round" color={color}>
              <Path path={ticks.other} opacity={0.4} />
              <Path path={ticks.half} opacity={0.65} />
              <Path path={ticks.numbered} />
            </Group>
            {Array.from({ length: numerals }, (_, i) => (
              <Numeral key={i} place={i} first={first} x={x} width={width} from={from} to={to} color={color} />
            ))}
          </Group>
        </Mask>
        {/* Drawn with the ticks, so the two arrive in one frame. */}
        <RoundedRect x={width / 2 - 1.5} y={0} width={3} height={NEEDLE} r={1.5} color={color} />
      </Canvas>
      <Animated.ScrollView
        ref={scroll}
        horizontal
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        showsHorizontalScrollIndicator={false}
        contentOffset={{ x: opened * GAP, y: 0 }}
        snapToInterval={GAP}
        onScroll={onScroll}
        scrollEventThrottle={16}
        overScrollMode="never"
        bounces={false}
        contentContainerStyle={{ paddingHorizontal: width / 2 }}>
        <View style={{ width: last * GAP, height: HEIGHT }} />
      </Animated.ScrollView>
    </View>
  );
}

/** The number under one numbered tick, which changes as the ruler slides by. */
function Numeral({
  place,
  first,
  x,
  width,
  from,
  to,
  color,
}: {
  place: number;
  first: SharedValue<number>;
  x: SharedValue<number>;
  width: number;
  from: number;
  to: number;
  color: string;
}) {
  const text = useDerivedValue(() => {
    const whole = from + first.get() + place;
    return whole < from || whole > to ? '' : String(whole);
  });
  const left = useDerivedValue(
    () => width / 2 + (first.get() + place) * TURN - x.get() - (text.get().length * DIGIT) / 2,
  );
  return <Text font={font} text={text} x={left} y={TOP + TICK.numbered + NUMERAL + 8} color={color} opacity={0.7} />;
}

const styles = StyleSheet.create({
  ruler: { height: HEIGHT },
});
