import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { useKeypadOpen } from '@/components/keypad';
import { radius, spacing, useColors } from '@/constants/theme';
import type { Workout } from '@/db/types';
import { adjustRest, endRest } from '@/db/workouts';
import { cancelRestAlert, scheduleRestAlert } from '@/lib/rest-alert';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';

export function RestBar({ workout }: { workout: Workout }) {
  const db = useSQLiteContext();
  const c = useColors();
  const insets = useSafeAreaInsets();
  // With the keypad open, the bar sits directly on top of it.
  const keypadOpen = useKeypadOpen();
  const endsAt = workout.rest_ends_at;
  const now = useNow(endsAt != null, 250);
  const remaining = endsAt == null ? 0 : Math.ceil((endsAt - now) / 1000);

  useEffect(() => {
    if (endsAt != null && remaining <= 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      endRest(db, workout.id);
    }
  }, [db, endsAt, remaining, workout.id]);

  if (endsAt == null || remaining <= 0) return null;

  const total = workout.rest_seconds ?? remaining;
  const adjust = async (delta: number) => {
    await adjustRest(db, workout.id, delta);
    if (endsAt + delta * 1000 > Date.now()) scheduleRestAlert(endsAt + delta * 1000);
    else cancelRestAlert();
  };

  return (
    <Animated.View
      entering={SlideInDown.duration(240)}
      exiting={SlideOutDown.duration(200)}
      style={[
        styles.bar,
        {
          backgroundColor: c.surface,
          bottom: (keypadOpen ? 0 : insets.bottom) + spacing.sm,
          boxShadow: '0 4px 24px rgba(0,0,0,0.18)',
        },
      ]}>
      <View style={[styles.track, { backgroundColor: c.accentTint }]}>
        <View style={[styles.progress, { backgroundColor: c.accentFill, width: `${(remaining / total) * 100}%` }]} />
      </View>
      <View style={styles.controls}>
        <Button title="−15" variant="tinted" size="small" onPress={() => adjust(-15)} />
        <Text style={[styles.time, { color: c.text }]}>{formatDuration(remaining)}</Text>
        <Button title="+15" variant="tinted" size="small" onPress={() => adjust(15)} />
        <Button
          title="Skip"
          size="small"
          onPress={() => {
            cancelRestAlert();
            endRest(db, workout.id);
          }}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  track: { height: 4 },
  progress: { height: 4 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  time: { flex: 1, textAlign: 'center', fontSize: 28, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
