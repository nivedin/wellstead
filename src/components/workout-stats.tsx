import { Canvas } from '@shopify/react-native-skia';
import { useIsFocused } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  LayoutAnimationConfig,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
} from 'react-native-reanimated';

import { BodyFigure } from '@/components/body/body-figure';
import { useDurationSheet } from '@/components/duration-sheet';
import { HeartGlyph, HeartLine } from '@/components/heart-line';
import { Stat } from '@/components/stat';
import { spacing, useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import type { WorkoutDetail } from '@/db/workouts';
import { heartScale, LIVE_GAP, type HeartSample } from '@/lib/heart';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';
import { workedMuscles } from '@/lib/muscle-progress';
import { completedVolume } from '@/lib/training';
import { formatDuration, toDisplayWeight } from '@/lib/units';
import { useLiveHeart } from '@/lib/use-live-heart';
import { useNow } from '@/lib/use-now';
import { HEART_WINDOW } from '@/lib/watch-sync';

/**
 * Pinned under the header: the clock, what's been lifted, and how many sets are done. With a watch
 * measuring, the heart rate joins them, live. On a finished workout the time opens its duration, to
 * correct one that was left running.
 */
export function WorkoutStats({ workout, unit }: { workout: WorkoutDetail; unit: Unit }) {
  const c = useColors();
  const still = useReducedMotion();
  const live = workout.ended_at == null;
  // Its own clock, so the second tick redraws this strip and not every set on the page.
  const now = useNow(live);
  const focused = useIsFocused();
  const heart = useLiveHeart(workout.id, live && focused);
  const sets = workout.exercises.flatMap((e) => e.sets);
  const done = sets.filter((s) => s.completed_at != null).length;
  const share = sets.length > 0 ? done / sets.length : 0;
  // Every working set, done or not: what the whole workout trains.
  const worked = workedMuscles(
    workout.exercises.map((e) => ({
      name: e.exercise.name,
      muscle: e.exercise.muscle,
      sets: e.sets.filter((s) => s.tag !== 'warmup').length,
    })),
  );
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: withTiming(share, { duration: 220 }) }] }));
  const duration = useDurationSheet(workout);
  const time = formatDuration(((workout.ended_at ?? now) - workout.started_at) / 1000);

  // The heart's line shows only where each of the other three still has the room its value takes,
  // measured, so Volume is never cut short. The body figure gives way to the heart first.
  const [row, setRow] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const measure = (key: string) => (width: number) =>
    setWidths((all) => (all[key] === width ? all : { ...all, [key]: width }));
  const widest = Math.max(...['time', 'volume', 'sets'].map((key) => widths[key] ?? Infinity));
  const withLine = (widths.heart ?? Infinity) + spacing.sm + SPARK_WIDTH;
  const roomForLine = (row - withLine) / 3 >= widest + spacing.sm;
  const move = still ? undefined : LinearTransition.duration(200);

  return (
    <View style={{ backgroundColor: c.background }}>
      <View style={[styles.track, { backgroundColor: c.separator }]}>
        <Animated.View style={[styles.fill, { backgroundColor: c.accentFill }, fill]} />
      </View>
      <LayoutAnimationConfig skipEntering>
        <View
          style={[styles.row, { borderBottomColor: c.separator }]}
          onLayout={(e) => setRow(e.nativeEvent.layout.width - spacing.md * 2)}>
          <Animated.View layout={move} style={styles.stat}>
            {live ? (
              <Measured onWidth={measure('time')}>
                <Stat label="Time" value={time} color={c.accent} maxFontSizeMultiplier={MAX_TEXT_SCALE} />
              </Measured>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Duration, ${time}`}
                hitSlop={spacing.sm}
                onPress={duration.open}
                style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <Stat label="Time" value={time} color={c.accent} maxFontSizeMultiplier={MAX_TEXT_SCALE} />
              </Pressable>
            )}
          </Animated.View>
          <Animated.View layout={move} style={styles.stat}>
            <Measured onWidth={measure('volume')}>
              <Stat
                rises
                maxFontSizeMultiplier={MAX_TEXT_SCALE}
                label="Volume"
                value={`${Math.round(toDisplayWeight(completedVolume(sets), unit)).toLocaleString()} ${unit}`}
              />
            </Measured>
          </Animated.View>
          <Animated.View layout={move} style={styles.stat}>
            <Measured onWidth={measure('sets')}>
              <Stat rises maxFontSizeMultiplier={MAX_TEXT_SCALE} label="Sets" value={`${done}/${sets.length}`} />
            </Measured>
          </Animated.View>
          {heart ? (
            <Animated.View key="heart" entering={fadeIn(200)} exiting={fadeOut(200)}>
              <HeartStat samples={heart} line={roomForLine} onWidth={measure('heart')} />
            </Animated.View>
          ) : (
            worked.length > 0 && (
              <Animated.View key="figure" entering={fadeIn(200)} exiting={fadeOut(200)} style={styles.figure}>
                <BodyFigure worked={worked} width={FIGURE_WIDTH} height={FIGURE_HEIGHT} />
              </Animated.View>
            )
          )}
        </View>
      </LayoutAnimationConfig>
      {!live && duration.sheet}
    </View>
  );
}

/** Reports the width its content takes, not the width it's given. */
function Measured({ onWidth, children }: { onWidth: (width: number) => void; children: ReactNode }) {
  return (
    <View style={styles.measured} onLayout={(e) => onWidth(e.nativeEvent.layout.width)}>
      {children}
    </View>
  );
}

/** The live heart rate: the newest reading, and with `line` the last two minutes of them. */
function HeartStat({
  samples,
  line,
  onWidth,
}: {
  samples: HeartSample[];
  line: boolean;
  onWidth: (width: number) => void;
}) {
  const c = useColors();
  const [newestAt, bpm] = samples[samples.length - 1];
  const { lo, hi } = heartScale(samples);
  return (
    <View accessible accessibilityLabel={`Heart rate, ${bpm} beats per minute`} style={styles.heart}>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.label, { color: c.textSecondary }]}>
        Heart
      </Text>
      <View style={styles.heartRow}>
        {/* The glyph and the number: what the stat takes without its line. */}
        <View style={styles.beats} onLayout={(e) => onWidth(e.nativeEvent.layout.width)}>
          <HeartGlyph size={13} colors={[c.heartHot, c.heart, c.heartDeep]} color={c.heart} />
          <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.value, { color: c.text }]}>
            {bpm}
          </Text>
        </View>
        {line && (
          // It comes and goes as the other stats' values grow and shrink, so it fades.
          <Animated.View key="spark" entering={fadeIn(200)} exiting={fadeOut(200)}>
            <Canvas style={styles.spark}>
              <HeartLine
                samples={samples}
                from={newestAt - HEART_WINDOW}
                to={newestAt}
                lo={lo}
                hi={hi}
                top={3}
                width={SPARK_WIDTH - 3.5}
                height={SPARK_HEIGHT - 4}
                gap={LIVE_GAP}
                color={c.heart}
                lineWidth={1.7}
                area={[0.55, 0.19]}
                fade={0.5}
                dot={2.4}
              />
            </Canvas>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

/** Tucked into the strip's padding, so it doesn't make the strip taller. */
const FIGURE_WIDTH = 26;
const FIGURE_HEIGHT = 52;
const SPARK_WIDTH = 46;
const SPARK_HEIGHT = 22;

const styles = StyleSheet.create({
  track: { height: 3 },
  fill: { height: 3, transformOrigin: 'left' },
  row: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stat: { flex: 1 },
  measured: { alignSelf: 'flex-start' },
  heart: { gap: 2 },
  label: { fontSize: 13 },
  heartRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  beats: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  value: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  spark: { width: SPARK_WIDTH, height: SPARK_HEIGHT },
  figure: { alignSelf: 'center', marginVertical: -spacing.sm },
});
