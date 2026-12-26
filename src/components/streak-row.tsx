import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { BarPicture, ROW_BAR } from '@/components/bar/bar-picture';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { useColors } from '@/constants/theme';
import { barLoad, streakHeadline, type Streak } from '@/lib/streak';

/** The streak on Today: how long, the next step, and the bar. Opens its page. */
export function StreakRow({ streak }: { streak: Streak | undefined }) {
  const c = useColors();
  const paper = usePaper();
  // Its place is kept until it's known, so nothing below moves.
  if (!streak) return <View style={styles.row} />;
  const { number, unit, line } = streakHeadline(streak);
  return (
    <PressScale
      accessibilityLabel={`Streak: ${number} ${unit}, ${line}`}
      onPress={() => router.push('/streak')}
      style={styles.row}>
      <BarPicture what={barLoad(streak)} {...ROW_BAR} style={styles.bar} />
      <View style={styles.words}>
        <Text style={[styles.unit, { color: paper.dim }]} maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit>
          <Text style={[styles.number, { color: paper.ink }]}>{number}</Text> {unit}
        </Text>
        <Text style={[styles.line, { color: c.accent }]} maxFontSizeMultiplier={1.4} numberOfLines={2}>
          {line}
        </Text>
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: ROW_BAR.height, justifyContent: 'center' },
  words: { marginRight: ROW_BAR.width - 4 },
  number: { fontSize: 46, lineHeight: 50, fontWeight: '700', letterSpacing: -1.6, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 17, lineHeight: 50, letterSpacing: -0.2 },
  line: { fontSize: 17, lineHeight: 24, fontWeight: '600', letterSpacing: -0.2 },
  bar: { position: 'absolute', right: -8, top: '50%', marginTop: -ROW_BAR.height / 2 },
});
