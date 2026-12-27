import { Canvas, Circle, DashPathEffect, Group, Line, Rect, vec } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import {
  ReduceMotion,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { HeartLine } from '@/components/heart-line';
import { usePaper } from '@/components/one/paper';
import { words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { CARD_GAP, heartScale, heartSummary, type HeartSample } from '@/lib/heart';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { stepped, type Bead, type Moment, type Read } from '@/lib/past-workout';

/** The line starts and ends this far in, so what's at its ends isn't cut off. */
const IN = 4;
/** Two moments are this far apart. */
const STEP = 3;
/** The heart's line, from its top to its foot, and how little it's drawn on, in beats. */
const CURVE = { top: 8, high: 46, least: 30 };
/** The sets under it, a superset's exercises under one another, and the room under those. */
const SETS = { under: 17, apart: 9, room: 15 };
/** A finger that rests on it so long means to read it: one on its way to scroll the page doesn't. */
const RESTS = 130;

/** How many moments a workout's line so wide is read at. */
export const momentsAcross = (width: number) => Math.max(2, Math.round((width - 2 * IN) / STEP) + 1);

type Props = {
  from: number;
  to: number;
  beads: Bead[];
  heart: HeartSample[] | null;
  moments: Moment[];
  width: number;
  read: Read | null;
  onRead: (read: Read | null) => void;
  /** A set aloud, as the beads have it, or with null the workout. */
  say: (bead: number | null) => string;
  /** The times at its ends. */
  ends: [string, string];
};

/** A workout from its start to its end: how hard the heart went, and every set under that. A finger along it reads each. */
export function Timeline({ from, to, beads, heart, moments, width, read, onRead, say, ends }: Props) {
  const c = useColors();
  const paper = usePaper();
  const wide = width - 2 * IN;
  const last = moments.length - 1;
  const apart = wide / last;
  const x = (at: number) => IN + ((at - from) / Math.max(1, to - from)) * wide;

  const { lo, hi } = heartScale(heart ?? [], CURVE.least);
  const y = (bpm: number) => CURVE.top + CURVE.high * (1 - (bpm - lo) / (hi - lo));
  const summary = heart && heartSummary(heart);
  const sets = heart ? CURVE.top + CURVE.high + SETS.under : CURVE.top;
  const lineOf = (bead: Bead) => sets + bead.line * SETS.apart;
  const height =
    beads.length === 0
      ? CURVE.top + CURVE.high + SETS.room
      : sets + Math.max(...beads.map((b) => b.line)) * SETS.apart + SETS.room;
  const reads = read?.bead ?? null;
  const now = reads === null ? null : beads[reads];

  // Each exercise's sets are on one line, from its first to its last.
  const spans = new Map<number, { line: number; from: number; to: number }>();
  for (const bead of beads) {
    const span = spans.get(bead.exercise);
    if (span) span.to = bead.at;
    else spans.set(bead.exercise, { line: lineOf(bead), from: bead.at, to: bead.at });
  }

  // The finger's mark keeps up with it on its own; what it reads is told to the page as it gets there.
  const finger = useSharedValue(-1);
  const heights = moments.map(({ bpm }) => (bpm === null ? -1 : y(bpm)));
  const at = useDerivedValue(() => Math.max(0, finger.get()));
  const marked = useDerivedValue(() => (finger.get() < 0 ? 0 : 1));
  const unmarked = useDerivedValue(() => 1 - marked.get());
  const place = useDerivedValue(() => [{ translateX: IN + at.get() * apart }]);
  const beat = useDerivedValue(() => heights[at.get()] ?? -1);
  const beats = useDerivedValue(() => (marked.get() && beat.get() >= 0 ? 1 : 0));
  const glow = useDerivedValue(() => 0.28 * beats.get());
  const mark = useDerivedValue(() => 0.55 * marked.get());

  const tell = (moment: number) => {
    if (moment < 0) return onRead(null);
    const bead = moments[moment]?.bead ?? null;
    if (bead !== reads) Haptics.selectionAsync();
    onRead({ moment, bead });
  };
  useAnimatedReaction(
    () => finger.get(),
    (is, was) => {
      if (was !== null && is !== was) scheduleOnRN(tell, is);
    },
  );
  const momentAt = (where: number) => {
    'worklet';
    return Math.min(last, Math.max(0, Math.round((where - IN) / apart)));
  };
  const pan = usePanGesture({
    activeOffsetX: [-5, 5],
    failOffsetY: [-10, 10],
    onBegin: (e) => {
      'worklet';
      finger.set(
        withDelay(
          RESTS,
          withTiming(momentAt(e.x), { duration: 0, reduceMotion: ReduceMotion.Never }),
          ReduceMotion.Never,
        ),
      );
    },
    onActivate: (e) => {
      'worklet';
      finger.set(momentAt(e.x));
    },
    onUpdate: (e) => {
      'worklet';
      finger.set(momentAt(e.x));
    },
    onFinalize: () => {
      'worklet';
      finger.set(-1);
    },
  });

  return (
    <View>
      <GestureDetector gesture={pan}>
        <View
          // Without sets there's nothing to go along: what the heart came to is said over it.
          accessible={beads.length > 0}
          accessibilityRole="adjustable"
          accessibilityLabel="Workout, Set by Set"
          accessibilityValue={{ text: say(reads) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) =>
            onRead(stepped(read, e.nativeEvent.actionName === 'increment' ? 1 : -1, beads, from, to, moments.length))
          }
          style={{ width, height }}>
          <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
            {heart && summary && (
              <>
                <Line
                  p1={vec(IN, y(summary.average))}
                  p2={vec(width - IN, y(summary.average))}
                  color={c.heart}
                  opacity={0.55}
                  strokeWidth={1}
                  strokeCap="round">
                  <DashPathEffect intervals={[1, 5]} />
                </Line>
                <HeartLine
                  samples={heart}
                  from={from}
                  to={to}
                  lo={lo}
                  hi={hi}
                  left={IN}
                  top={CURVE.top}
                  width={wide}
                  height={CURVE.high}
                  gap={CARD_GAP}
                  color={c.heart}
                  gradient={[c.heartHot, c.heartDeep]}
                  lineWidth={2}
                />
                <Circle cx={x(summary.maxAt)} cy={y(summary.max)} r={4} color={c.heartText} opacity={unmarked} />
              </>
            )}
            {[...spans].map(([exercise, span]) => (
              <Line
                key={exercise}
                p1={vec(x(span.from), span.line)}
                p2={vec(x(span.to), span.line)}
                color={exercise === now?.exercise ? c.accent : paper.off}
                strokeWidth={2}
                strokeCap="round"
              />
            ))}
            {beads.map((bead, i) => (
              <Circle
                key={i}
                cx={x(bead.at)}
                cy={lineOf(bead)}
                r={bead.record || i === reads ? 4 : 3}
                color={i === reads ? paper.ink : bead.record ? c.accent : bead.warmup ? paper.faint : paper.dim}
              />
            ))}
            <Group transform={place}>
              <Rect x={-0.5} y={0} width={1} height={height - SETS.room} color={paper.ink} opacity={mark} />
              <Circle cx={0} cy={beat} r={9} color={c.heart} opacity={glow} />
              <Circle cx={0} cy={beat} r={4.5} color={c.heartText} opacity={beats} />
            </Group>
          </Canvas>
        </View>
      </GestureDetector>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.ends}>
        {ends.map((time, i) => (
          <Text key={i} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.small, { color: paper.dim }]}>
            {time}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ends: { marginTop: 4, flexDirection: 'row', justifyContent: 'space-between' },
});
