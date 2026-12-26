import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, type ComponentProps } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { useColors } from '@/constants/theme';
import type { Workout } from '@/db/types';
import { useActiveWorkout } from '@/db/use-query';
import { adjustRest, endRest } from '@/db/workouts';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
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

/** The lit line along a floating bar's foot. */
export function FootLine({ style }: { style: ComponentProps<typeof Animated.View>['style'] }) {
  const c = useColors();
  const { dark } = usePaper();
  return (
    <Animated.View
      style={[
        styles.line,
        {
          experimental_backgroundImage: `linear-gradient(90deg, ${c.accentFill}, ${dark ? c.accentPale : c.accentBright})`,
          boxShadow: `0 0 14px ${c.accent}`,
        },
        style,
      ]}
    />
  );
}

/** What's left of a rest, a little less of it or more, and none; the time itself does `onOpen`, where there is one. */
export function RestControls({ workout, onOpen }: { workout: Workout; onOpen?: () => void }) {
  const db = useSQLiteContext();
  const paper = usePaper();
  const endsAt = workout.rest_ends_at;
  const now = useNow(endsAt != null, 250);
  const remaining = endsAt == null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));
  const total = workout.rest_seconds ?? remaining;
  const left = useSharedValue(1);

  // Runs down continuously, and eases to its new length when ±15 changes the rest. It reports time
  // left, so it keeps running under Reduce Motion.
  useEffect(() => {
    if (endsAt == null || total <= 0) return;
    const ms = Math.max(0, endsAt - Date.now());
    const settle = Math.min(160, ms);
    left.set(
      withSequence(
        withTiming(ms / (total * 1000), { duration: settle, reduceMotion: ReduceMotion.Never }),
        withTiming(0, { duration: ms - settle, easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
      ),
    );
  }, [endsAt, total, left]);

  const line = useAnimatedStyle(() => ({ transform: [{ scaleX: left.get() }] }));

  // From what the database now holds, not this render's value, which a second quick tap would still see.
  const adjust = async (delta: number) => {
    Haptics.selectionAsync();
    const next = await adjustRest(db, workout.id, delta);
    if (next != null) scheduleRestAlert(next);
    else cancelRestAlert();
  };
  const skip = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    cancelRestAlert();
    endRest(db, workout.id);
  };

  const ink = { color: paper.ink };
  const button = (title: string, label: string, onPress: () => void, quiet = true) => (
    <PressScale
      accessibilityLabel={label}
      hitSlop={{ top: 7, bottom: 7 }}
      onPress={onPress}
      style={[styles.button, quiet && { backgroundColor: paper.quiet }]}>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.title, ink]}>
        {title}
      </Text>
    </PressScale>
  );

  return (
    <View style={styles.controls}>
      {button('−15', '15 seconds less', () => adjust(-15))}
      <Pressable
        accessibilityRole={onOpen ? 'button' : 'timer'}
        accessibilityLabel={onOpen ? `Resume ${workout.name}` : undefined}
        accessibilityValue={onOpen ? { text: formatDuration(remaining) } : undefined}
        disabled={!onOpen}
        hitSlop={{ top: 14, bottom: 14 }}
        onPress={onOpen}
        style={styles.time}>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.clock, ink]}>
          {formatDuration(remaining)}
        </Text>
      </Pressable>
      {button('+15', '15 seconds more', () => adjust(15))}
      {button('Skip', 'Skip Rest', skip, false)}
      <FootLine style={[styles.whole, line]} />
    </View>
  );
}

/** The space round its buttons, which are as round as the bar they're in. */
const INSET = 7;

const styles = StyleSheet.create({
  line: { position: 'absolute', left: 0, bottom: 0, height: 3 },
  whole: { right: 0, transformOrigin: 'left' },
  controls: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: INSET, paddingHorizontal: INSET },
  button: { height: 44, borderRadius: 22, paddingHorizontal: 15, justifyContent: 'center' },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  time: { flex: 1 },
  clock: { textAlign: 'center', fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
});
