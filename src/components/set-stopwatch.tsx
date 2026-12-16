import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { radius, useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { useNow } from '@/lib/use-now';
import { formatDuration } from '@/lib/units';

/** A timed set's field while its stopwatch runs: the time so far, counting up. */
export function StopwatchTime({ startedAt, style }: { startedAt: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const seconds = Math.max(0, Math.floor((useNow(true, 250) - startedAt) / 1000));
  return (
    <View
      accessibilityRole="timer"
      accessibilityLabel={`Stopwatch, ${formatDuration(seconds)}`}
      style={[styles.field, { backgroundColor: c.surface, borderColor: c.accent }, style]}>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[styles.time, { color: c.accent }]}>
        {formatDuration(seconds)}
      </Text>
    </View>
  );
}

/** Play beside a timed set's field, and stop while it counts. */
export function StopwatchButton({ running, onPress }: { running: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={running ? 'Stop Stopwatch' : 'Start Stopwatch'}
      onPress={onPress}
      hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: running ? c.accentFill : c.surface, opacity: pressed ? 0.6 : 1 },
      ]}>
      <Icon
        ios={running ? 'stop.fill' : 'play.fill'}
        android={running ? 'stop' : 'play_arrow'}
        filled
        size={running ? 16 : 18}
        color={running ? c.onAccent : c.accent}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The same box as a workout's set field, so the row doesn't move when one takes the other's place.
  field: {
    height: 40,
    borderRadius: radius.input,
    borderCurve: 'continuous',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  time: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  button: {
    width: 40,
    height: 40,
    borderRadius: radius.input,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
