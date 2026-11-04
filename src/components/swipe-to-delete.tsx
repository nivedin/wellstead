import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from '@/components/icon';
import { useColors } from '@/constants/theme';

// How far, as a share of the row's width, a swipe must go before letting go deletes.
const THRESHOLD = 0.35;

/** Swipe the row left to delete it. Letting go short of the threshold puts it back. */
export function SwipeToDelete({ onDelete, children }: { onDelete: () => void; children: ReactNode }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const armed = useSharedValue(false);

  const tick = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

  const pan = usePanGesture({
    // Left only, and only once the finger clearly moves sideways, so the page still scrolls.
    activeOffsetX: -12,
    failOffsetY: [-10, 10],
    onUpdate: (e) => {
      'worklet';
      x.set(Math.min(0, e.translationX));
      const past = -x.get() > width * THRESHOLD;
      if (past !== armed.get()) {
        armed.set(past);
        scheduleOnRN(tick);
      }
    },
    onDeactivate: () => {
      'worklet';
      if (armed.get()) {
        x.set(
          withTiming(-width, { duration: 180, easing: Easing.out(Easing.cubic) }, (finished) => {
            if (finished) scheduleOnRN(onDelete);
          }),
        );
      } else {
        x.set(withSpring(0, { damping: 20, stiffness: 260 }));
      }
      armed.set(false);
    },
  });

  const row = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const icon = useAnimatedStyle(() => ({
    opacity: interpolate(-x.get(), [16, 56], [0, 1], 'clamp'),
    transform: [{ scale: armed.get() ? withSpring(1.15) : withSpring(1) }],
  }));

  return (
    <View style={styles.clip} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={[StyleSheet.absoluteFill, styles.behind, { backgroundColor: c.destructive }]}>
        <Animated.View style={icon}>
          <Icon ios="trash" android="delete" color="#FFFFFF" />
        </Animated.View>
      </View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[{ backgroundColor: c.surface }, row]}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  behind: { alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 20 },
});
