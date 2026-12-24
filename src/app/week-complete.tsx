import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, BackHandler, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WeekLanding } from '@/components/bar/week-landing';
import { Button } from '@/components/button';
import { spacing, useColors } from '@/constants/theme';
import { getStreakAfter } from '@/db/streak';
import { useQuery } from '@/db/use-query';
import { toToday } from '@/lib/after-workout';
import { streakHeadline } from '@/lib/streak';

/** The workout just done finished the week: its plate goes onto the bar, and the count goes up. */
export default function WeekComplete() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const still = useReducedMotion();
  const streak = useQuery((db) => getStreakAfter(db, id, Date.now()), [id], { live: false });
  const [landed, setLanded] = useState(false);

  // One way out: Android back does what Continue does.
  const [on] = useState(() => () => router.replace({ pathname: '/next-workout', params: { id } }));
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      on();
      return true;
    });
    return () => sub.remove();
  }, [on]);

  // Nothing to celebrate after all, as when the workout was deleted meanwhile.
  const nothing = streak !== undefined && !streak.complete;
  useEffect(() => {
    if (nothing) toToday();
  }, [nothing]);

  if (!streak || nothing) return <View style={[styles.screen, { backgroundColor: c.background }]} />;
  const { number, unit, line } = streakHeadline(streak);

  const land = () => {
    setLanded(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    AccessibilityInfo.announceForAccessibility(`Week complete. ${number} ${unit}. ${line}`);
  };
  const digit = (value: number, shown: boolean, from: number) => (
    <Animated.Text
      maxFontSizeMultiplier={1.1}
      style={[
        styles.number,
        { color: c.text },
        !still && styles.moves,
        styles.fades,
        { opacity: shown ? 1 : 0, transform: [{ translateY: shown || still ? 0 : from }] },
      ]}>
      {value}
    </Animated.Text>
  );

  return (
    <View style={[styles.screen, { backgroundColor: c.background }]}>
      <StatusBar style="auto" />
      <WeekLanding
        weeks={streak.weeks}
        parts={streak.target}
        onLand={land}
        style={{ width, height: Math.min(width * 1.25, height * 0.56), marginTop: insets.top }}
      />
      <View style={styles.words} accessible accessibilityLabel={`${number} ${unit}, ${line}`}>
        <View style={styles.count}>
          <View>
            {digit(number, landed, 24)}
            <View style={StyleSheet.absoluteFill}>{number > 1 && digit(number - 1, !landed, -24)}</View>
          </View>
          <Text style={[styles.unit, { color: c.text }]} maxFontSizeMultiplier={1.3}>
            {unit}
          </Text>
        </View>
        <Animated.Text style={[styles.line, styles.fades, { color: c.accent, opacity: landed ? 1 : 0 }]}>
          {line}
        </Animated.Text>
      </View>
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <Button title="Continue" onPress={on} style={styles.button} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  words: { flex: 1, paddingHorizontal: spacing.lg, justifyContent: 'center' },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  number: { fontSize: 128, lineHeight: 132, fontWeight: '700', letterSpacing: -5, fontVariant: ['tabular-nums'] },
  fades: { transitionProperty: 'opacity', transitionDuration: 300 },
  moves: { transitionProperty: ['opacity', 'transform'], transitionDuration: 400, transitionTimingFunction: 'ease-out' },
  unit: { fontSize: 34, fontWeight: '700', letterSpacing: -0.5 },
  line: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  footer: { paddingHorizontal: spacing.lg },
  button: { minHeight: 56 },
});
