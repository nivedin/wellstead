import type { ReactNode } from 'react';
import { StyleSheet, Text, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, FadeOut, useSharedValue } from 'react-native-reanimated';

import { GradientHeader } from '@/components/gradient-header';
import { PressScale } from '@/components/press-scale';
import { spacing, useColors } from '@/constants/theme';
import { formatDuration } from '@/lib/units';

type Props = {
  /** The workout in progress, if any. */
  active: { name: string; started_at: number } | null;
  now: number;
  onPress: () => void;
  /** The header buttons, beside the title. */
  actions: ReactNode;
  /** From `useScrolledPast`. */
  onLayout: (e: LayoutChangeEvent) => void;
};

/** The Workout tab's header: Start Empty Workout, or the workout in progress with its clock. */
export function WorkoutHero({ active, now, onPress, actions, onLayout }: Props) {
  const c = useColors();
  const pressed = useSharedValue(0);

  return (
    <GradientHeader title="Workout" actions={actions} pressed={pressed} onLayout={onLayout}>
      <PressScale
        onPress={onPress}
        pressed={pressed}
        accessibilityLabel={active ? `Resume ${active.name}` : undefined}
        style={styles.pill}>
        {active ? (
          <Animated.View
            key="resume"
            entering={FadeIn.duration(250)}
            exiting={FadeOut.duration(150)}
            style={styles.row}>
            <Text style={[styles.pillText, styles.name, { color: c.accentFill }]} numberOfLines={1}>
              {active.name}
            </Text>
            <Text style={[styles.pillText, styles.clock, { color: c.accentFill }]}>
              {formatDuration((now - active.started_at) / 1000)}
            </Text>
          </Animated.View>
        ) : (
          <Animated.Text
            key="start"
            entering={FadeIn.duration(250)}
            exiting={FadeOut.duration(150)}
            style={[styles.pillText, { color: c.accentFill }]}>
            Start Empty Workout
          </Animated.Text>
        )}
      </PressScale>
    </GradientHeader>
  );
}

const styles = StyleSheet.create({
  pill: {
    marginTop: 88,
    height: 58,
    borderRadius: 29,
    borderCurve: 'continuous',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, alignSelf: 'stretch' },
  pillText: { fontSize: 18, fontWeight: '700' },
  name: { flex: 1 },
  clock: { fontVariant: ['tabular-nums'] },
});
