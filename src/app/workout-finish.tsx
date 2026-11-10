import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { WorkoutBody } from '@/components/body/workout-body';
import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
import { getWorkoutWork } from '@/db/recommend';
import type { Unit } from '@/db/types';
import { useQuery, useSettings } from '@/db/use-query';
import { getFinishSummary, type FinishSummary } from '@/db/workouts';
import { muscleLabel } from '@/lib/labels';
import { roundSets, workedMuscles, type BodyMuscle, type WorkedMuscle } from '@/lib/muscle-progress';
import { formatDuration, toDisplayWeight } from '@/lib/units';

// The app icon's mark: stroke 13% of the diameter, 86% drawn, the gap centred at 40° past 12 o'clock.
const RING = 220;
const STROKE = Math.round(RING * 0.13);
const OPEN = 0.86;
const GAP_AT = 40;
/** Once the body is up, the ring sits in the corner at this size. */
const DOCKED = 0.3;
/** Muscles named under the body. */
const NAMED = 3;

// The circle, starting where the drawn part begins just past the gap (Skia's 0° is 3 o'clock). It sweeps
// just under a full turn: from an angle off the quarter marks, Skia can reduce 360° to a single point.
const ring = Skia.PathBuilder.Make()
  .addArc(
    { x: STROKE / 2, y: STROKE / 2, width: RING - STROKE, height: RING - STROKE },
    GAP_AT - 90 + 180 * (1 - OPEN),
    359.9,
  )
  .build();

/** Lands on the workout in History, with the list underneath to go back to. */
function leave(id: string) {
  router.replace({ pathname: '/train/history/[id]', params: { id } }, { withAnchor: true });
}

/** Shown once after Finish. Done, or Android back, lands on the workout in History. */
export default function WorkoutFinish() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const summary = useQuery((db) => getFinishSummary(db, id), [id]);
  const settings = useSettings();
  const work = useQuery((db) => getWorkoutWork(db, id), [id]);
  const worked = useMemo(() => workedMuscles(work ?? []), [work]);

  // One way out: Android back does what Done does.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leave(id);
      return true;
    });
    return () => sub.remove();
  }, [id]);

  // No finished workout to sum up, such as one deleted meanwhile: on to the Workout tab, not a blank screen.
  const gone = summary === null;
  useEffect(() => {
    if (gone) router.dismissTo('/train');
  }, [gone]);

  return (
    <View style={[styles.screen, { backgroundColor: c.accentFill }]}>
      <StatusBar style="light" />
      {summary && settings && work && (
        <Summary summary={summary} worked={worked} unit={settings.unit} onDone={() => leave(id)} />
      )}
    </View>
  );
}

type SummaryProps = { summary: FinishSummary; worked: WorkedMuscle[]; unit: Unit; onDone: () => void };

function Summary({ summary, worked, unit, onDone }: SummaryProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const end = useSharedValue(reduceMotion ? 1 : OPEN);
  const stage = useSharedValue({ width: 0, height: 0 });
  const docked = useSharedValue(0);
  const [ringDrawn, setRingDrawn] = useState(false);
  const [bodyUp, setBodyUp] = useState(false);
  const [selected, setSelected] = useState<BodyMuscle | null>(null);

  useEffect(() => {
    const success = () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setRingDrawn(true);
    };
    if (reduceMotion) {
      success();
      return;
    }
    end.set(
      withDelay(
        250,
        withTiming(1, { duration: 600, easing: Easing.inOut(Easing.cubic) }, (finished) => {
          if (finished) scheduleOnRN(success);
        }),
      ),
    );
  }, [end, reduceMotion]);

  const seconds = useCountUp(summary.seconds, !reduceMotion);
  const volume = useCountUp(toDisplayWeight(summary.volume_kg, unit), !reduceMotion);
  const sets = useCountUp(summary.set_count, !reduceMotion);

  const ringStyle = useAnimatedStyle(() => {
    const { width, height } = stage.get();
    const inset = (RING * DOCKED) / 2;
    return {
      transform: [
        { translateX: docked.get() * (width / 2 - inset) },
        { translateY: docked.get() * (inset - height / 2) },
        { scale: 1 + (DOCKED - 1) * docked.get() },
      ],
    };
  });

  const onBodyUp = () => {
    setBodyUp(true);
    docked.set(reduceMotion ? 1 : withTiming(1, { duration: 400, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
  };

  const select = (muscle: BodyMuscle | null) => {
    if (muscle !== selected) Haptics.selectionAsync();
    setSelected(muscle);
  };

  const shown = worked.find((w) => w.muscle === selected);

  return (
    <View style={[styles.content, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.md }]}>
      {/* Waits for the ring, because setting up the body would stall the count-up. */}
      <View style={styles.stage} onLayout={(e) => stage.set(e.nativeEvent.layout)}>
        {ringDrawn && worked.length > 0 && (
          <WorkoutBody worked={worked} selected={selected} onSelect={select} onReady={onBodyUp} />
        )}
        <Animated.View style={[styles.ring, ringStyle]} pointerEvents="none">
          <Canvas style={StyleSheet.absoluteFill}>
            <Path path={ring} style="stroke" strokeWidth={STROKE} strokeCap="round" color="#FFFFFF" end={end} />
          </Canvas>
          <Text style={styles.number} maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1}>
            #{summary.number}
          </Text>
        </Animated.View>
      </View>

      <View style={styles.title}>
        <Text style={styles.name} numberOfLines={2}>
          {summary.name}
        </Text>
        {worked.length > 0 && (
          <Animated.Text
            style={[styles.muscles, { opacity: bodyUp ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 200 }]}
            numberOfLines={1}>
            {shown
              ? `${muscleLabel[shown.muscle]} · ${roundSets(shown.sets)} ${shown.sets === 1 ? 'set' : 'sets'}`
              : worked
                  .slice(0, NAMED)
                  .map((w) => muscleLabel[w.muscle])
                  .join(' · ')}
          </Animated.Text>
        )}
        {summary.record_count > 0 && (
          <View style={styles.records}>
            <Icon ios="trophy.fill" android="emoji_events" size={16} color="#FFFFFF" />
            <Text style={styles.recordsText}>
              {summary.record_count} {summary.record_count === 1 ? 'PR' : 'PRs'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.stats}>
        <Stat label="Time" value={formatDuration(seconds)} />
        <Stat label="Volume" value={`${Math.round(volume).toLocaleString()} ${unit}`} />
        <Stat label="Sets" value={String(Math.round(sets))} />
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={onDone}
        style={({ pressed }) => [styles.done, { opacity: pressed ? 0.8 : 1 }]}>
        <Text style={[styles.doneText, { color: c.accentFill }]}>Done</Text>
      </Pressable>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const COUNT_MS = 900;

/** Counts from zero up to `target`, easing out; shows `target` straight away when not `animate`. */
function useCountUp(target: number, animate: boolean) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!animate) return;
    let frame = 0;
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / COUNT_MS);
      setValue(target * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, animate]);
  return animate ? value : target;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, paddingHorizontal: spacing.lg },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  title: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.md, marginBottom: spacing.lg },
  number: {
    color: '#FFFFFF',
    fontSize: 64,
    fontWeight: '800',
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
    maxWidth: RING - STROKE * 2 - spacing.lg,
  },
  name: { color: '#FFFFFF', fontSize: 24, fontWeight: '700', textAlign: 'center' },
  muscles: { color: 'rgba(255, 255, 255, 0.72)', fontSize: 15, fontVariant: ['tabular-nums'] },
  records: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  recordsText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  stats: { flexDirection: 'row', marginBottom: spacing.xl },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { color: '#FFFFFF', fontSize: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { color: 'rgba(255, 255, 255, 0.72)', fontSize: 15 },
  done: { height: 54, borderRadius: 27, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  doneText: { fontSize: 17, fontWeight: '700' },
});
