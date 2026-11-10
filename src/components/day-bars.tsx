import { StyleSheet, Text, View } from 'react-native';

import { radius, spacing, useColors } from '@/constants/theme';

const HEIGHT = 72;

/** One bar a day, as a share of the goal; the last day is today. */
export function DayBars({ days, goal }: { days: { day: number; value: number }[]; goal: number }) {
  const c = useColors();
  return (
    <View style={styles.row}>
      {days.map(({ day, value }, i) => {
        const today = i === days.length - 1;
        const share = goal > 0 ? Math.min(value / goal, 1) : 0;
        return (
          <View key={day} style={styles.column}>
            <View style={[styles.slot, { backgroundColor: c.accentTint }]}>
              <View style={[styles.bar, { height: `${share * 100}%`, backgroundColor: c.accent }]} />
            </View>
            <Text style={[styles.label, today ? { color: c.text, fontWeight: '700' } : { color: c.textSecondary }]}>
              {new Date(day).toLocaleDateString(undefined, { weekday: 'narrow' })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', gap: spacing.xs },
  column: { alignItems: 'center', gap: spacing.xs },
  slot: { width: 10, height: HEIGHT, borderRadius: radius.pill, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: '100%', borderRadius: radius.pill },
  label: { fontSize: 12 },
});
