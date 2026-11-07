import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState, type ReactNode } from 'react';
import {
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, { FadeIn, FadeOut, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GrainyGradient } from '@/components/grainy-gradient';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { hex, spacing } from '@/constants/theme';

type Props = {
  title: string;
  /** Buttons beside the title. */
  actions?: ReactNode;
  /** Below the title, still on the gradient. */
  children?: ReactNode;
  /** 0 at rest, 1 while something on it is pressed: the lights swell. */
  pressed?: SharedValue<number>;
  /** It has scrolled away, so the lights stop. */
  still?: boolean;
  /** From `useScrolledPast`. */
  onLayout: (e: LayoutChangeEvent) => void;
};

/**
 * A tab's title on the grainy gradient, from behind the status bar down, fading into the page.
 * It scrolls with the page; pair it with `StatusBarCover` for once it has gone.
 */
export function GradientHeader({ title, actions, children, pressed, still, onLayout }: Props) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const insets = useSafeAreaInsets();

  return (
    <View onLayout={onLayout} style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
      <GrainyGradient pressed={pressed} still={still} fadeTo={hex[scheme].background} />
      <View style={styles.titleRow}>
        <Text style={styles.title}>{title}</Text>
        {actions}
      </View>
      {children}
    </View>
  );
}

/**
 * Light status bar icons over the gradient. Once it has scrolled away, default icons on a strip of
 * page colour, so the page doesn't show through behind them.
 */
export function StatusBarCover({ scrolledPast }: { scrolledPast: boolean }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();

  return (
    <>
      {focused && <StatusBar style={scrolledPast ? 'auto' : 'light'} />}
      {scrolledPast && (
        <Animated.View
          entering={FadeIn.duration(150)}
          exiting={FadeOut.duration(150)}
          pointerEvents="none"
          style={[styles.cover, { height: insets.top, backgroundColor: hex[scheme].background }]}
        />
      )}
    </>
  );
}

/** Tracks whether a `GradientHeader` at the top of a scroll view has left the status bar. */
export function useScrolledPast() {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const [scrolledPast, setScrolledPast] = useState(false);
  return {
    scrolledPast,
    onLayout: (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height),
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) =>
      setScrolledPast(e.nativeEvent.contentOffset.y > height - insets.top),
  };
}

/** Bottom padding for a tab's page: on iOS the tab bar floats over the end of it. */
export function useTabPagePadding() {
  const insets = useSafeAreaInsets();
  return spacing.xl + useWorkoutBarPadding() + (process.env.EXPO_OS === 'ios' ? insets.bottom + 49 : 0);
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0 },
  header: { paddingHorizontal: spacing.md, paddingBottom: 72 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#FFFFFF', fontSize: 34, fontWeight: '700', letterSpacing: -0.4 },
});
