import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeypadOpen } from '@/components/keypad';
import { PressScale } from '@/components/press-scale';
import { RestBar } from '@/components/rest-bar';
import { spacing, useColors } from '@/constants/theme';
import { useQuery } from '@/db/use-query';
import { getActiveWorkout } from '@/db/workouts';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';

const HEIGHT = 56;
// The rest controls, which are taller than the pill.
const ROOM = 80 + spacing.md;

/** The extra room a page needs at its end, so the bar never covers its last row. */
export function useWorkoutBarPadding() {
  const active = useQuery(getActiveWorkout, []);
  return active ? ROOM : 0;
}

/**
 * The workout in progress, floating above the tab bar on every tab, where tapping it opens the
 * workout, and at the bottom of the workout page, with no `tabBarHeight`, where tapping it closes
 * the page. A running rest replaces it with the rest controls.
 */
export function WorkoutBar({ tabBarHeight }: { tabBarHeight?: number }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const active = useQuery(getActiveWorkout, []);
  const keypadOpen = useKeypadOpen();
  const now = useNow(!!active);

  if (!active) return null;
  if (active.rest_ends_at != null) return <RestBar workout={active} tabBarHeight={tabBarHeight} />;
  if (keypadOpen) return null;

  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      exiting={FadeOut.duration(150)}
      style={[styles.bar, { bottom: (tabBarHeight ?? insets.bottom) + spacing.sm }]}>
      <PressScale
        accessibilityLabel={`${tabBarHeight == null ? 'Close' : 'Resume'} ${active.name}`}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          if (tabBarHeight == null) router.back();
          else router.push('/workout');
        }}
        style={[styles.pill, { backgroundColor: c.accentFill }]}>
        <Text style={[styles.name, { color: c.onAccent }]} numberOfLines={1}>
          {active.name}
        </Text>
        <Text style={[styles.clock, { color: c.onAccent }]}>{formatDuration((now - active.started_at) / 1000)}</Text>
      </PressScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: spacing.md, right: spacing.md },
  pill: {
    height: HEIGHT,
    borderRadius: HEIGHT / 2,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
  },
  name: { flex: 1, fontSize: 17, fontWeight: '600' },
  clock: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
