import { ActivityIndicator, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { pill } from '@/components/undo';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { spacing } from '@/constants/theme';
import { useSyncState } from '@/lib/account';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

/**
 * Floats above the tab bar while an account's data comes down to a phone that has just signed in,
 * so pages that are still filling up say why. It looks like `Undo`, and lets touches through.
 */
export function FetchingPill({ tabBarHeight }: { tabBarHeight: number }) {
  const paper = usePaper();
  const workoutBar = useWorkoutBarPadding();
  const { restoring } = useSyncState();
  if (!restoring) return null;

  return (
    <Animated.View
      entering={fadeIn(180)}
      exiting={fadeOut(140)}
      pointerEvents="none"
      style={[pill.wrap, { bottom: tabBarHeight + spacing.sm + workoutBar }]}>
      <View
        accessibilityLiveRegion="polite"
        style={[pill.shape, { backgroundColor: paper.menu, boxShadow: paper.menuShadow }]}>
        <ActivityIndicator size="small" color={paper.dim} />
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[pill.title, { color: paper.ink }]}>
          Fetching Workouts
        </Text>
      </View>
    </Animated.View>
  );
}
