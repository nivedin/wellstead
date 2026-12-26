import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, useColorScheme, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useWorkoutBarPadding } from '@/components/workout-bar';
import { hex, spacing } from '@/constants/theme';
import { fadeIn, fadeOut } from '@/lib/motion';
import { TAB_BAR, useWindowInsets } from '@/lib/window-insets';

/**
 * The status bar over a page that scrolls beneath it: its icons go by the page, and once something's under them they
 * get a strip of page colour with a soft lower edge.
 */
export function StatusBarCover({ shown }: { shown: boolean }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const page = hex[scheme].background;

  return (
    <>
      {focused && <StatusBar style="auto" />}
      {shown && (
        <Animated.View entering={fadeIn(150)} exiting={fadeOut(150)} pointerEvents="none" style={styles.cover}>
          <View style={{ height: insets.top, backgroundColor: page }} />
          <View style={[styles.edge, { experimental_backgroundImage: `linear-gradient(${page}, ${page}00)` }]} />
        </Animated.View>
      )}
    </>
  );
}

/** Bottom padding for a tab's page: on iOS the tab bar floats over the end of it. */
export function useTabPagePadding() {
  const insets = useWindowInsets();
  return spacing.xl + useWorkoutBarPadding() + (process.env.EXPO_OS === 'ios' ? insets.bottom + TAB_BAR : 0);
}

/** How far up an `UndoPill` sits on a tab's page or one pushed from it: clear of the tab bar and the floating bar. */
export function useUndoBottom() {
  return useTabPagePadding() - spacing.md;
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0 },
  edge: { height: 12 },
});
