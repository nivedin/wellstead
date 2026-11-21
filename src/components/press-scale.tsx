import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const easing = Easing.bezier(0.23, 1, 0.32, 1);

type Props = Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** How far the view shrinks under the finger. */
  scale?: number;
  /** Also written 0 → 1 on press, for effects that react to the press. */
  pressed?: SharedValue<number>;
};

/** A pressable that sinks under the finger and settles back. */
export function PressScale({ children, style, scale = 0.97, pressed, onPressIn, onPressOut, ...rest }: Props) {
  const own = useSharedValue(0);
  const progress = pressed ?? own;
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - (1 - scale) * progress.get() }],
  }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...rest}
      onPressIn={(e) => {
        progress.set(withTiming(1, { duration: 100, easing }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        progress.set(withTiming(0, { duration: 160, easing }));
        onPressOut?.(e);
      }}
      style={[style, animatedStyle]}>
      {children}
    </AnimatedPressable>
  );
}
