import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { LayoutAnimationConfig, useSharedValue } from 'react-native-reanimated';

import { GradientHeader } from '@/components/gradient-header';
import { PressScale } from '@/components/press-scale';
import { spacing, useColors } from '@/constants/theme';
import { fadeIn } from '@/lib/motion';

type Props = {
  /** A workout is in progress: the floating bar takes over from the button. */
  active: boolean;
  onPress: () => void;
  /** The header buttons, beside the title. */
  actions: ReactNode;
  /** From `useScrolledPast`. */
  scrolledPast: boolean;
  onLayout: (e: LayoutChangeEvent) => void;
  onPillLayout: (e: LayoutChangeEvent) => void;
};

/** The Workout tab's header, with Start Empty Workout unless a workout is in progress. */
export function WorkoutHero({ active, onPress, actions, scrolledPast, onLayout, onPillLayout }: Props) {
  const c = useColors();
  const pressed = useSharedValue(0);

  return (
    <GradientHeader title="Workout" actions={actions} pressed={pressed} still={scrolledPast} onLayout={onLayout}>
      {/* There from the start when the tab opens; it fades back in once a workout ends. */}
      <LayoutAnimationConfig skipEntering>
        {active ? (
          <View style={styles.space} />
        ) : (
          <Animated.View entering={fadeIn(200)} onLayout={onPillLayout} style={styles.space}>
            <PressScale onPress={onPress} pressed={pressed} style={styles.pill}>
              <Text style={[styles.pillText, { color: c.accentFill }]}>Start Empty Workout</Text>
            </PressScale>
          </Animated.View>
        )}
      </LayoutAnimationConfig>
    </GradientHeader>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: 58,
    borderRadius: 29,
    borderCurve: 'continuous',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  space: { marginTop: 88, height: 58 },
  pillText: { fontSize: 18, fontWeight: '700' },
});
