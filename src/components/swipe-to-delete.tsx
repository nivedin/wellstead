import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from '@/components/icon';
import { useColors } from '@/constants/theme';
import { fadeIn } from '@/lib/motion';

// How far, as a share of the row's width, a swipe must go before letting go deletes.
const THRESHOLD = 0.35;

/**
 * Swipe the row left to delete it. Letting go short of the threshold puts it back.
 * A new row fades in; when one goes, the rows after it slide up into its place.
 */
export function SwipeToDelete({
  onDelete,
  background,
  bare = false,
  label,
  children,
}: {
  onDelete: () => void;
  /** What the row sits on; the card colour when left out. */
  background?: ColorValue;
  /** For a row straight on the page, with what's behind it showing: the red comes in from the side with it. */
  bare?: boolean;
  /**
   * What a screen reader says for the row, which then offers Delete as an action. For rows of
   * plain text: one with controls inside keeps them reachable and has its own way to delete.
   */
  label?: string;
  children: ReactNode;
}) {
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
  // Only there while swiping, so it never shows through a row that's fading in.
  const behind = useAnimatedStyle(() => ({ opacity: x.get() < 0 ? 1 : 0 }));
  const icon = useAnimatedStyle(() => ({
    opacity: interpolate(-x.get(), [16, 56], [0, 1], 'clamp'),
    transform: [{ scale: armed.get() ? withSpring(1.15) : withSpring(1) }],
  }));

  const bin = (
    <Animated.View style={icon}>
      <Icon ios="trash" android="delete" color={c.onAccent} />
    </Animated.View>
  );

  return (
    <Animated.View
      // Fades in once the rows below have slid out of its way.
      entering={fadeIn(200).delay(180)}
      layout={LinearTransition.duration(200)}
      style={styles.clip}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {!bare && (
        <Animated.View style={[StyleSheet.absoluteFill, styles.behind, { backgroundColor: c.destructive }, behind]}>
          {bin}
        </Animated.View>
      )}
      <GestureDetector gesture={pan}>
        <Animated.View
          accessible={label !== undefined}
          accessibilityLabel={label}
          accessibilityActions={label === undefined ? undefined : [{ name: 'delete', label: 'Delete' }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'delete') onDelete();
          }}
          style={[{ backgroundColor: bare ? 'transparent' : (background ?? c.surface) }, row]}>
          {children}
          {bare && <View style={[styles.beside, { backgroundColor: c.destructive }]}>{bin}</View>}
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  behind: { alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 20 },
  beside: { position: 'absolute', left: '100%', top: 0, bottom: 0, width: '100%', justifyContent: 'center', paddingHorizontal: 20 },
});
