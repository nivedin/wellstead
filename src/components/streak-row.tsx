import { StyleSheet, Text, View } from 'react-native';

import { BarPicture, ROW_BAR } from '@/components/bar/bar-picture';
import { useStreakTop } from '@/components/bar/streak-top';
import { glideTo, Glides } from '@/components/glide/glide';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { useColors } from '@/constants/theme';
import { barLoad, streakHeadline, type Streak } from '@/lib/streak';

/** The streak on Today: how long, the next step, and the bar. Opens its page. Its place is kept until it's known, so nothing below moves. */
export const StreakRow = ({ streak }: { streak: Streak | undefined }) =>
  streak ? <Known streak={streak} /> : <View style={styles.row} />;

function Known({ streak }: { streak: Streak }) {
  const c = useColors();
  const paper = usePaper();
  const { number, unit, line } = streakHeadline(streak);
  const { carry, read } = useStreakTop(streak);
  const bar = <BarPicture what={barLoad(streak)} {...ROW_BAR} />;
  return (
    <PressScale
      accessibilityLabel={`Streak: ${number} ${unit}, ${line}`}
      onPressIn={() => {
        read().catch(() => {});
      }}
      onPress={() => glideTo('/streak', carry)}
      style={styles.row}>
      <Glides as="plates" look={{ of: 'view', node: bar, same: true }} style={styles.bar}>
        {bar}
      </Glides>
      <View style={styles.words}>
        <View style={styles.count}>
          <Glides as="weeks">
            <Text style={[styles.number, { color: paper.ink }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>
              {number}
            </Text>
          </Glides>
          <Text style={[styles.unit, { color: paper.dim }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>
            {unit}
          </Text>
        </View>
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
  count: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  unit: { flexShrink: 1, fontSize: 17, lineHeight: 24, letterSpacing: -0.2 },
  line: { fontSize: 17, lineHeight: 24, fontWeight: '600', letterSpacing: -0.2 },
  bar: { position: 'absolute', right: -8, top: '50%', marginTop: -ROW_BAR.height / 2 },
});
