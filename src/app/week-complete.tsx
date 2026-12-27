import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { WeekLanding } from '@/components/bar/week-landing';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { EDGE } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { getStreakAfter } from '@/db/streak';
import { useQuery } from '@/db/use-query';
import { toToday } from '@/lib/after-workout';
import { readFinishPage } from '@/lib/finish-page';
import { streakHeadline } from '@/lib/streak';
import { useBack } from '@/lib/use-back';
import { useWindowInsets } from '@/lib/window-insets';

/** The workout just done finished the week: its plate goes onto the bar, and the count goes up. */
export default function WeekComplete() {
  const c = useColors();
  const paper = usePaper();
  const insets = useWindowInsets();
  const { width, height } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const still = useReducedMotion();
  const streak =
    useQuery((db) => getStreakAfter(db, id, Date.now()), [id], { live: false }) ?? readFinishPage(id)?.page?.streak;
  const [landed, setLanded] = useState(false);

  // One way out: Android back does what Done does.
  useBack(toToday);

  // Nothing to celebrate after all, as when the workout was deleted meanwhile.
  const nothing = streak !== undefined && !streak.complete;
  useEffect(() => {
    if (nothing) toToday();
  }, [nothing]);

  if (!streak || nothing) return <View style={[styles.screen, { backgroundColor: paper.page }]} />;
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
        { color: paper.ink },
        !still && styles.moves,
        styles.fades,
        { opacity: shown ? 1 : 0, transform: [{ translateY: shown || still ? 0 : from }] },
      ]}>
      {value}
    </Animated.Text>
  );

  return (
    <View style={[styles.screen, { backgroundColor: paper.page }]}>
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
          <Text style={[styles.unit, { color: paper.ink }]} maxFontSizeMultiplier={1.3}>
            {unit}
          </Text>
        </View>
        <Animated.Text style={[styles.line, styles.fades, { color: c.accent, opacity: landed ? 1 : 0 }]}>
          {line}
        </Animated.Text>
      </View>
      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom + 6, EDGE) }]}>
        <GoButton kind="done" title="Done" onPress={toToday} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  words: { flex: 1, paddingHorizontal: EDGE, justifyContent: 'center' },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  number: { fontSize: 128, lineHeight: 132, fontWeight: '700', letterSpacing: -5, fontVariant: ['tabular-nums'] },
  fades: { transitionProperty: 'opacity', transitionDuration: 300 },
  moves: { transitionProperty: ['opacity', 'transform'], transitionDuration: 400, transitionTimingFunction: 'ease-out' },
  unit: { fontSize: 34, fontWeight: '700', letterSpacing: -0.5 },
  line: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  foot: { paddingHorizontal: EDGE },
});
