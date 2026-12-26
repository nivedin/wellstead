import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated from 'react-native-reanimated';

import { useKeypadOpen } from '@/components/keypad';
import { PressScale } from '@/components/press-scale';
import { RestBar } from '@/components/rest-bar';
import { spacing, useColors } from '@/constants/theme';
import { useActiveWorkout } from '@/db/use-query';
import { fadeIn, fadeOut } from '@/lib/motion';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';

const HEIGHT = 56;
/** The most its text grows with the system's text size: as big as still fits in the pill. */
const MAX_SCALE = 2;
// The rest controls, which are taller than the pill.
const ROOM = 80 + spacing.md;

// Whether a page showing the workout itself, Today's card in progress, has asked for the bar to step aside.
let hidden = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Hides the bar, not the rest controls, while a page already shows the workout; false brings it back. */
export function hideWorkoutBar(hide: boolean) {
  if (hidden === hide) return;
  hidden = hide;
  for (const listener of listeners) listener();
}

/** The extra room a page needs at its end, so the bar never covers its last row. */
export function useWorkoutBarPadding() {
  const active = useActiveWorkout();
  return active ? ROOM : 0;
}

/**
 * The workout in progress, floating above the tab bar on every tab once the workout page is left or
 * minimised; tapping it opens the workout. A running rest replaces it with the rest controls, which
 * also sit at the bottom of a page opened over the workout, with no `tabBarHeight`.
 */
export function WorkoutBar({ tabBarHeight }: { tabBarHeight?: number }) {
  const c = useColors();
  const active = useActiveWorkout();
  const keypadOpen = useKeypadOpen();
  const stepAside = useSyncExternalStore(subscribe, () => hidden);
  const now = useNow(!!active);

  if (!active) return null;
  if (active.rest_ends_at != null) return <RestBar workout={active} tabBarHeight={tabBarHeight} />;
  // The workout page has its own clock, and its own way out.
  if (keypadOpen || tabBarHeight == null || stepAside) return null;

  return (
    <Animated.View
      entering={fadeIn(200)}
      exiting={fadeOut(150)}
      style={[styles.bar, { bottom: tabBarHeight + spacing.sm }]}>
      <PressScale
        accessibilityLabel={`Resume ${active.name}`}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          router.push('/workout');
        }}
        style={[styles.pill, { backgroundColor: c.accentFill }]}>
        <Text style={[styles.name, { color: c.onAccent }]} numberOfLines={1} maxFontSizeMultiplier={MAX_SCALE}>
          {active.name}
        </Text>
        <Text style={[styles.clock, { color: c.onAccent }]} maxFontSizeMultiplier={MAX_SCALE}>
          {formatDuration((now - active.started_at) / 1000)}
        </Text>
      </PressScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: spacing.md, right: spacing.md },
  pill: {
    height: HEIGHT,
    borderRadius: HEIGHT / 2,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
  },
  name: { flex: 1, fontSize: 17, fontWeight: '600' },
  clock: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
