import * as Haptics from 'expo-haptics';
import { useEffect, useSyncExternalStore } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glides } from '@/components/glide/glide';
import { useToWorkout } from '@/components/glide/to-workout';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { FootLine, RestControls } from '@/components/rest-bar';
import { spacing } from '@/constants/theme';
import type { Workout } from '@/db/types';
import { useActiveWorkout, useQuery } from '@/db/use-query';
import { getShareDone } from '@/db/workouts';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';
import { openWorkout } from '@/lib/open-workout';
import { useShownWorkout } from '@/lib/starting';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';

/** The most its text grows with the system's text size: as big as still fits in the bar. */
const MAX_SCALE = 1.4;
const HEIGHT = 58;
/** From the screen's sides, and over what's under it. */
const SIDE = 20;
const OVER = 10;

// The pages in view that show the workout themselves, Today's and Workout's first screens: the bar steps aside for them.
const showing = new Set<symbol>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Hides the bar, not the rest controls, while the page calling this already shows the workout. */
export function useWorkoutShown(shown: boolean) {
  useEffect(() => {
    if (!shown) return;
    const page = Symbol();
    showing.add(page);
    tell();
    return () => {
      showing.delete(page);
      tell();
    };
  }, [shown]);
}

/** The extra room a page needs at its end, so the bar never covers its last row. */
export function useWorkoutBarPadding() {
  const active = useActiveWorkout();
  return active ? OVER + HEIGHT + spacing.lg : 0;
}

/**
 * The workout in progress, floating above the tab bar on every tab once the workout page is left or
 * minimised; tapping it opens the workout. While a rest runs it holds the rest's controls, and does so
 * at the foot of a page opened over the workout too, which gives no `tabBarHeight`.
 */
export function WorkoutBar({ tabBarHeight }: { tabBarHeight?: number }) {
  const active = useShownWorkout();
  const stepAside = useSyncExternalStore(subscribe, () => showing.size > 0);
  const insets = useSafeAreaInsets();
  const paper = usePaper();
  const still = useReducedMotion();
  const toWorkout = useToWorkout();
  const pressed = useSharedValue(0);
  const sink = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.03 * pressed.get() }] }));

  if (!active) return null;
  const resting = active.rest_ends_at != null;
  // The workout page has its own clock, and its own way out.
  if (!resting && (tabBarHeight == null || stepAside)) return null;

  const open = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    openWorkout(toWorkout.fromBar(active.name));
  };
  return (
    <Animated.View
      entering={riseIn(12, still).duration(240)}
      exiting={fadeOut(150)}
      style={[styles.bar, { bottom: OVER + (tabBarHeight ?? insets.bottom) }]}>
      <Animated.View style={[styles.surface, { backgroundColor: paper.menu, boxShadow: paper.menuShadow }, sink]}>
        {resting ? (
          <Animated.View key="rest" entering={fadeIn(160)} exiting={fadeOut(100)} style={styles.inside}>
            <RestControls workout={active} onOpen={tabBarHeight == null ? undefined : open} />
          </Animated.View>
        ) : (
          <Animated.View key="running" entering={fadeIn(160)} exiting={fadeOut(100)} style={styles.inside}>
            <Running workout={active} pressed={pressed} onOpen={open} />
          </Animated.View>
        )}
      </Animated.View>
    </Animated.View>
  );
}

/** What's running, for how long, and how far along it is. */
function Running({ workout, pressed, onOpen }: { workout: Workout; pressed: SharedValue<number>; onOpen: () => void }) {
  const paper = usePaper();
  const now = useNow();
  const share = useQuery((db) => getShareDone(db, workout.id), [workout.id], { tables: ['workout_set', 'workout_exercise'] }) ?? 0;
  return (
    <PressScale
      accessibilityLabel={`Resume ${workout.name}`}
      onPress={onOpen}
      // The whole bar sinks, not only what's in it.
      pressed={pressed}
      scale={1}
      style={styles.running}>
      <Glides as="bar name" style={styles.name}>
        <Text style={[styles.text, { color: paper.ink }]} numberOfLines={1} maxFontSizeMultiplier={MAX_SCALE}>
          {workout.name}
        </Text>
      </Glides>
      <Text style={[styles.text, styles.clock, { color: paper.dim }]} maxFontSizeMultiplier={MAX_SCALE}>
        {formatDuration((now - workout.started_at) / 1000)}
      </Text>
      <Text style={[styles.text, styles.resume, { color: paper.ink }]} maxFontSizeMultiplier={MAX_SCALE}>
        Resume
      </Text>
      {share > 0 && <FootLine style={{ width: `${share * 100}%` }} />}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: SIDE, right: SIDE, height: HEIGHT },
  surface: { flex: 1, borderRadius: HEIGHT / 2 },
  // The line at its foot is cut to its corners.
  inside: { ...StyleSheet.absoluteFill, borderRadius: HEIGHT / 2, overflow: 'hidden' },
  running: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 22 },
  text: { fontSize: 17, lineHeight: 24, fontWeight: '700', letterSpacing: -0.2 },
  // A long name gives way to the clock.
  name: { flexShrink: 1 },
  clock: { fontWeight: '400', fontVariant: ['tabular-nums'] },
  resume: { marginLeft: 'auto' },
});
