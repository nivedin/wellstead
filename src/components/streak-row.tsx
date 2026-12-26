import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { BarPicture, ROW_BAR } from '@/components/bar/bar-picture';
import { PressScale } from '@/components/press-scale';
import { spacing, useColors } from '@/constants/theme';
import { barLoad, streakHeadline, type Streak } from '@/lib/streak';

/** The streak on Today: how long, the next step, and the bar. Opens its page. */
export function StreakRow({ streak }: { streak: Streak | undefined }) {
  const c = useColors();
  // Its place is kept until it's known, so nothing below moves.
  if (!streak) return <View style={styles.row} />;
  const { number, unit, line } = streakHeadline(streak);
  return (
    <PressScale
      accessibilityLabel={`Streak: ${number} ${unit}, ${line}`}
      onPress={() => router.push('/streak')}
      style={styles.row}>
      <View style={styles.words}>
        <Text style={[styles.title, { color: c.text }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>
          {number} {unit}
        </Text>
        <Text style={[styles.line, { color: c.accent }]} maxFontSizeMultiplier={1.4} numberOfLines={2}>
          {line}
        </Text>
      </View>
      <BarPicture what={barLoad(streak)} {...ROW_BAR} style={styles.bar} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: ROW_BAR.height, justifyContent: 'center' },
  words: { marginLeft: 6, marginRight: ROW_BAR.width + spacing.sm },
  title: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  line: { fontSize: 17, lineHeight: 22, fontWeight: '600', marginTop: 2 },
  bar: { position: 'absolute', right: 0, top: '50%', marginTop: -ROW_BAR.height / 2 },
});
