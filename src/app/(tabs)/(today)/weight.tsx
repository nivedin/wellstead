import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { WeightChart } from '@/components/weight-chart';
import { useWeightLog } from '@/components/weight-log';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { radius, spacing, useColors } from '@/constants/theme';
import { deleteBodyWeight, listBodyWeight } from '@/db/body-weight';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { addDays, startOfDay } from '@/lib/days';
import { formatWeight, toDisplayWeight } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { formatWeightChange, weightChange } from '@/lib/weight-change';

export default function WeightScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const barPadding = useWorkoutBarPadding();
  const today = startOfDay(useNow(true, 60_000));
  const settings = useQuery(getSettings, []);
  const entries = useQuery(listBodyWeight, []);
  const weightLog = useWeightLog(settings?.unit ?? 'kg', entries?.[0]?.kg);

  if (!settings || !entries) {
    return <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: c.background }} />;
  }

  const unit = settings.unit;
  const latest = entries[0];
  const change = weightChange(entries, 30);
  const recent = entries.filter((e) => e.logged_at >= addDays(today, -89));
  const points = recent.toReversed().map((e) => ({ at: e.logged_at, value: toDisplayWeight(e.kg, unit) }));

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + barPadding }]}>
      {latest && (
        <View style={styles.top}>
          <Text style={[styles.value, { color: c.text }]}>
            {formatWeight(latest.kg, unit)} <Text style={[styles.unit, { color: c.textSecondary }]}>{unit}</Text>
          </Text>
          {change != null && (
            <Text style={[styles.change, { color: c.textSecondary }]}>{formatWeightChange(change, unit)} in 30 days</Text>
          )}
        </View>
      )}
      <Button title="Log Weight" onPress={weightLog.open} />

      {recent.length > 0 && (
        <View style={styles.section}>
          <Text style={[styles.title, { color: c.text }]}>Last 90 Days</Text>
          {points.length > 1 && (
            <View style={[styles.chart, { backgroundColor: c.surface }]}>
              <WeightChart points={points} />
            </View>
          )}
          <View style={[styles.card, { backgroundColor: c.surface }]}>
            {recent.map((entry, i) => (
              <SwipeToDelete key={entry.id} onDelete={() => deleteBodyWeight(db, entry.id)}>
                <View
                  style={[
                    styles.row,
                    i > 0 && { borderTopColor: c.separator, borderTopWidth: StyleSheet.hairlineWidth },
                  ]}>
                  <Text style={[styles.rowText, { color: c.textSecondary }]}>
                    {new Date(entry.logged_at).toLocaleDateString(undefined, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </Text>
                  <Text style={[styles.rowText, { color: c.text }]}>
                    {formatWeight(entry.kg, unit)} {unit}
                  </Text>
                </View>
              </SwipeToDelete>
            ))}
          </View>
        </View>
      )}
      {weightLog.sheet}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  top: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.md },
  value: { fontSize: 56, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 24, fontWeight: '600', letterSpacing: 0 },
  change: { fontSize: 15, fontVariant: ['tabular-nums'] },
  section: { gap: spacing.sm },
  title: { fontSize: 20, fontWeight: '700' },
  chart: { borderRadius: radius.group, borderCurve: 'continuous', padding: spacing.md },
  // Rows swiped away slide under the rounded corners.
  card: { borderRadius: radius.group, borderCurve: 'continuous', overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: spacing.md,
  },
  rowText: { fontSize: 16, fontVariant: ['tabular-nums'] },
});
