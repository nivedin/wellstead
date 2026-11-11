import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useWorkoutBarPadding } from '@/components/workout-bar';
import { radius, spacing, useColors } from '@/constants/theme';
import { useSyncState } from '@/lib/account';
import { fadeIn, fadeOut } from '@/lib/motion';

/**
 * Floats above the tab bar while an account's data comes down to a phone that has just signed in,
 * so pages that are still filling up say why. It looks like `UndoPill`, and lets touches through.
 */
export function FetchingPill({ tabBarHeight }: { tabBarHeight: number }) {
  const c = useColors();
  const workoutBar = useWorkoutBarPadding();
  const { restoring } = useSyncState();
  if (!restoring) return null;

  return (
    <Animated.View
      entering={fadeIn(180)}
      exiting={fadeOut(140)}
      pointerEvents="none"
      style={[styles.wrap, { bottom: tabBarHeight + spacing.sm + workoutBar }]}>
      <View
        accessibilityLiveRegion="polite"
        style={[styles.pill, { backgroundColor: c.text, boxShadow: '0 4px 16px rgba(0, 0, 0, 0.18)' }]}>
        <ActivityIndicator size="small" color={c.background} />
        <Text style={[styles.title, { color: c.background }]}>Fetching Workouts</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: {
    minHeight: 44,
    paddingHorizontal: spacing.md + spacing.xs,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: { fontSize: 17, fontWeight: '600' },
});
