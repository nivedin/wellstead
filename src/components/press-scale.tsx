import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const spring = { damping: 18, stiffness: 420, mass: 0.6 };

type Props = Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** How far the view shrinks under the finger. */
  scale?: number;
  /** Also written 0 → 1 on press, for effects that react to the press. */
  pressed?: SharedValue<number>;
};

/** A pressable that sinks under the finger and springs back. */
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
        progress.set(withSpring(1, spring));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        progress.set(withSpring(0, spring));
        onPressOut?.(e);
      }}
      style={[style, animatedStyle]}>
      {children}
    </AnimatedPressable>
  );
}
