import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { useKeypadOpen } from '@/components/keypad';
import { spacing, useColors } from '@/constants/theme';
import type { Workout } from '@/db/types';
import { useActiveWorkout } from '@/db/use-query';
import { adjustRest, endRest } from '@/db/workouts';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';
import { cancelRestAlert, scheduleRestAlert } from '@/lib/rest-alert';
import { ringRestOver } from '@/lib/sounds';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';

/** Ends the rest when its time is up, whichever screen is showing. */
export function RestEnd() {
  const db = useSQLiteContext();
  const active = useActiveWorkout();
  const id = active?.id;
  const endsAt = active?.rest_ends_at;

  useEffect(() => {
    if (id == null || endsAt == null) return;
    const timer = setTimeout(() => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // Coming back to a rest that ended a while ago, the notification has already rung.
      if (AppState.currentState === 'active' && Date.now() - endsAt < 1000) ringRestOver();
      endRest(db, id);
    }, endsAt - Date.now());
    return () => clearTimeout(timer);
  }, [db, id, endsAt]);

  return null;
}

/** Sits on the bottom edge of the workout page, or on the tab bar when given its height, where tapping the time opens the workout. */
export function RestBar({ workout, tabBarHeight }: { workout: Workout; tabBarHeight?: number }) {
  const db = useSQLiteContext();
  const c = useColors();
  const insets = useSafeAreaInsets();
  // With the keypad open, the bar sits directly on top of it.
  const keypadOpen = useKeypadOpen();
  const endsAt = workout.rest_ends_at;
  const now = useNow(endsAt != null, 250);
  const remaining = endsAt == null ? 0 : Math.ceil((endsAt - now) / 1000);
  const total = workout.rest_seconds ?? remaining;
  const left = useSharedValue(1);

  // Runs down continuously, and eases to its new length when ±15 changes the rest. It reports time
  // left, so it keeps running under Reduce Motion.
  useEffect(() => {
    if (endsAt == null || total <= 0) return;
    const ms = endsAt - Date.now();
    const settle = Math.min(160, ms);
    left.set(
      withSequence(
        withTiming(ms / (total * 1000), { duration: settle, reduceMotion: ReduceMotion.Never }),
        withTiming(0, { duration: ms - settle, easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
      ),
    );
  }, [endsAt, total, left]);

  const line = useAnimatedStyle(() => ({ transform: [{ scaleX: left.get() }] }));

  if (endsAt == null || remaining <= 0) return null;

  // From what the database now holds, not this render's value, which a second quick tap would still see.
  const adjust = async (delta: number) => {
    const next = await adjustRest(db, workout.id, delta);
    if (next != null) scheduleRestAlert(next);
    else cancelRestAlert();
  };

  return (
    <Animated.View
      entering={fadeIn(200)}
      exiting={fadeOut(150)}
      style={[
        styles.bar,
        {
          backgroundColor: c.surface,
          bottom: tabBarHeight ?? 0,
          paddingBottom: keypadOpen || tabBarHeight != null ? 0 : insets.bottom,
          boxShadow: '0 -4px 24px rgba(0,0,0,0.14)',
        },
      ]}>
      <View style={[styles.track, { backgroundColor: c.accentTint }]}>
        <Animated.View style={[styles.progress, { backgroundColor: c.accentFill }, line]} />
      </View>
      <View style={styles.controls}>
        <Button
          title="−15"
          variant="tinted"
          size="small"
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          style={styles.control}
          onPress={() => adjust(-15)}
        />
        <Pressable
          accessibilityRole={tabBarHeight == null ? undefined : 'button'}
          accessibilityLabel={tabBarHeight == null ? undefined : `Resume ${workout.name}`}
          disabled={tabBarHeight == null}
          hitSlop={spacing.md}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push('/workout');
          }}
          style={styles.timeArea}>
          <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.time, { color: c.text }]}>
            {formatDuration(remaining)}
          </Text>
        </Pressable>
        <Button
          title="+15"
          variant="tinted"
          size="small"
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          style={styles.control}
          onPress={() => adjust(15)}
        />
        <Button
          title="Skip"
          size="small"
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          style={styles.control}
          onPress={() => {
            cancelRestAlert();
            endRest(db, workout.id);
          }}
        />
      </View>
    </Animated.View>
  );
}

const TRACK = 3;
const CONTROL = 44;
/** How tall the bar stands above the bottom inset, for what floats over it. */
export const REST_BAR_HEIGHT = TRACK + CONTROL + spacing.md * 2;

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 0, right: 0 },
  track: { height: TRACK },
  progress: { height: TRACK, transformOrigin: 'left' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  control: { height: CONTROL, paddingHorizontal: spacing.md },
  timeArea: { flex: 1 },
  time: { textAlign: 'center', fontSize: 32, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
