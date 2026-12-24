import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { BarPicture } from '@/components/bar/bar-picture';
import { PressScale } from '@/components/press-scale';
import { useColors } from '@/constants/theme';
import { barLoad, streakHeadline, type Streak } from '@/lib/streak';

const HEIGHT = 112;
const BAR = { width: 196, height: 176 };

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
      <BarPicture what={barLoad(streak)} {...BAR} style={styles.bar} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  row: { height: HEIGHT, justifyContent: 'center' },
  words: { marginLeft: 6, marginRight: BAR.width - 36, zIndex: 1 },
  title: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  line: { fontSize: 17, lineHeight: 22, fontWeight: '600', marginTop: 2 },
  bar: { position: 'absolute', right: -28, top: (HEIGHT - BAR.height) / 2 },
});
