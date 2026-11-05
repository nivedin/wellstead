import type { ReactNode } from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GrainyGradient } from '@/components/grainy-gradient';
import { PressScale } from '@/components/press-scale';
import { hex, spacing, useColors } from '@/constants/theme';
import { formatDuration } from '@/lib/units';

type Props = {
  /** The workout in progress, if any. */
  active: { name: string; started_at: number } | null;
  now: number;
  onPress: () => void;
  /** The header buttons, beside the title. */
  actions: ReactNode;
};

/**
 * The top of the Workout tab, from behind the status bar down: the title on a grainy gradient,
 * then Start Empty Workout, or the workout in progress with its clock.
 */
export function WorkoutHero({ active, now, onPress, actions }: Props) {
  const c = useColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const insets = useSafeAreaInsets();
  const pressed = useSharedValue(0);

  return (
    <View style={[styles.hero, { paddingTop: insets.top + spacing.md }]}>
      <GrainyGradient pressed={pressed} fadeTo={hex[scheme].background} />
      <View style={styles.titleRow}>
        <Text style={styles.title}>Workout</Text>
        {actions}
      </View>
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
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: spacing.md, paddingBottom: 72, gap: 88 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#FFFFFF', fontSize: 34, fontWeight: '700', letterSpacing: -0.4 },
  pill: {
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
