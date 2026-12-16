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
import Animated, { type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GrainyGradient } from '@/components/grainy-gradient';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { hex, spacing, useColors } from '@/constants/theme';
import { fadeIn, fadeOut } from '@/lib/motion';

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
  const c = useColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const insets = useSafeAreaInsets();

  return (
    <View onLayout={onLayout} style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
      <GrainyGradient pressed={pressed} still={still} fadeTo={hex[scheme].background} />
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: c.onAccent }]} numberOfLines={2}>
          {title}
        </Text>
        {actions}
      </View>
      {children}
    </View>
  );
}

/**
 * Light status bar icons over the gradient. Once they'd sit on something pale, default icons on a
 * strip of page colour with a soft lower edge, so what's under them doesn't show through. A `plain`
 * page, with no gradient at its top, has default icons throughout.
 */
export function StatusBarCover({ shown, plain = false }: { shown: boolean; plain?: boolean }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const page = hex[scheme].background;

  return (
    <>
      {focused && <StatusBar style={shown || plain ? 'auto' : 'light'} />}
      {shown && (
        <Animated.View entering={fadeIn(150)} exiting={fadeOut(150)} pointerEvents="none" style={styles.cover}>
          <View style={{ height: insets.top, backgroundColor: page }} />
          <View style={[styles.edge, { experimental_backgroundImage: `linear-gradient(${page}, ${page}00)` }]} />
        </Animated.View>
      )}
    </>
  );
}

/**
 * Tracks a `GradientHeader` at the top of a scroll view as it leaves: `covered` once the status bar
 * needs its cover, `scrolledPast` once the whole header has gone.
 */
export function useScrolledPast() {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const [pill, setPill] = useState<number | null>(null);
  const [offset, setOffset] = useState<'top' | 'covered' | 'past'>('top');
  // Light icons read on the gradient, but not on a white button, nor where it has mostly faded into a light page.
  const pale = Math.min(pill ?? height, height * FADED);
  return {
    covered: offset !== 'top',
    scrolledPast: offset === 'past',
    onLayout: (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height),
    /** For a white button on the header, when it's a child of the header itself. */
    onPillLayout: (e: LayoutChangeEvent) => setPill(e.nativeEvent.layout.y),
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const bar = e.nativeEvent.contentOffset.y + insets.top;
      setOffset(bar > height ? 'past' : bar > pale ? 'covered' : 'top');
    },
  };
}

/** Bottom padding for a tab's page: on iOS the tab bar floats over the end of it. */
export function useTabPagePadding() {
  const insets = useSafeAreaInsets();
  return spacing.xl + useWorkoutBarPadding() + (process.env.EXPO_OS === 'ios' ? insets.bottom + 49 : 0);
}

/** How far up an `UndoPill` sits on a tab's page or one pushed from it: clear of the tab bar and the floating bar. */
export function useUndoBottom() {
  return useTabPagePadding() - spacing.md;
}

/** How far down the header the gradient is mostly page colour: its fade runs from 0.68 to the end. */
const FADED = 0.84;

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0 },
  edge: { height: 12 },
  header: { paddingHorizontal: spacing.md, paddingBottom: 72 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  // A long name wraps and gives way, so the buttons beside it stay on the page.
  title: { flexShrink: 1, fontSize: 34, fontWeight: '700', letterSpacing: -0.4 },
});
