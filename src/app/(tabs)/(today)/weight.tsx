import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import { Button } from '@/components/button';
import { useUndoBottom } from '@/components/gradient-header';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { UndoPill } from '@/components/undo-pill';
import { WeightChart } from '@/components/weight-chart';
import { useWeightLog } from '@/components/weight-log';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { radius, spacing, useColors } from '@/constants/theme';
import { deleteBodyWeight, listBodyWeight, restoreBodyWeight } from '@/db/body-weight';
import { useQuery, useSettings } from '@/db/use-query';
import { addDays, formatDay, recentDay, startOfDay } from '@/lib/days';
import { formatWeight, toDisplayWeight } from '@/lib/units';
import { clearUndo, offerUndo } from '@/lib/undo';
import { useNow } from '@/lib/use-now';
import { formatWeightChange, weightChange } from '@/lib/weight-change';

/** How far back the chart and list go: `days` counts today, and All has none. */
const ranges: { title: string; days?: number }[] = [
  { title: 'Last 90 Days', days: 90 },
  { title: 'Last Year', days: 365 },
  { title: 'All' },
];

export default function WeightScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const barPadding = useWorkoutBarPadding();
  const undoBottom = useUndoBottom();
  const today = startOfDay(useNow(true, 60_000));
  const settings = useSettings();
  const entries = useQuery(listBodyWeight, [], { tables: ['body_weight'] });
  const weightLog = useWeightLog(settings?.unit ?? 'kg', entries?.[0]?.kg);
  const [range, setRange] = useState(ranges[0]);

  // An offer to undo belongs to the page it was made on.
  useEffect(() => clearUndo, []);

  if (!settings || !entries) {
    return <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: c.background }} />;
  }

  const unit = settings.unit;
  const latest = entries[0];
  const change = weightChange(entries, 30);
  const from = range.days ? addDays(today, -(range.days - 1)) : 0;
  const shown = entries.filter((e) => e.logged_at >= from);
  const points = shown.toReversed().map((e) => ({ at: e.logged_at, value: toDisplayWeight(e.kg, unit) }));

  const remove = async (id: string) => {
    await deleteBodyWeight(db, id);
    offerUndo(() => restoreBodyWeight(db, id));
  };

  return (
    <>
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + barPadding }]}>
        {latest && (
          <View style={styles.top}>
            <Text style={[styles.value, { color: c.text }]}>
              {formatWeight(latest.kg, unit)} <Text style={[styles.unit, { color: c.textSecondary }]}>{unit}</Text>
            </Text>
            <Text style={[styles.when, { color: c.textSecondary }]}>
              {recentDay(latest.logged_at, today)}
              {change != null && ` · ${formatWeightChange(change, unit)} in 30 days`}
            </Text>
          </View>
        )}
        <Button title="Log Weight" onPress={weightLog.open} />

        {/* Mounted with the range's weights already there, so only one logged later fades in. */}
        <LayoutAnimationConfig key={range.title} skipEntering>
          {latest && (
            <View style={styles.section}>
              <View style={styles.heading}>
                <Menu
                  title="Show"
                  actions={ranges.map((r) => ({ title: r.title, selected: r === range, onPress: () => setRange(r) }))}>
                  <View style={styles.range}>
                    <Text style={[styles.title, { color: c.text }]}>{range.title}</Text>
                    <Icon ios="chevron.down" android="expand_more" size={16} color={c.accent} />
                  </View>
                </Menu>
              </View>
              {points.length > 1 && (
                <View style={[styles.chart, { backgroundColor: c.surface }]}>
                  <WeightChart points={points} />
                </View>
              )}
              {shown.length > 0 && (
                <View style={[styles.card, { backgroundColor: c.surface }]}>
                  {shown.map((entry, i) => {
                    const date = formatDay(entry.logged_at, today);
                    const weight = `${formatWeight(entry.kg, unit)} ${unit}`;
                    return (
                      <SwipeToDelete key={entry.id} label={`${date}, ${weight}`} onDelete={() => remove(entry.id)}>
                        <View
                          style={[
                            styles.row,
                            i > 0 && { borderTopColor: c.separator, borderTopWidth: StyleSheet.hairlineWidth },
                          ]}>
                          <Text style={[styles.rowText, { color: c.textSecondary }]}>{date}</Text>
                          <Text style={[styles.rowText, { color: c.text }]}>{weight}</Text>
                        </View>
                      </SwipeToDelete>
                    );
                  })}
                </View>
              )}
            </View>
          )}
        </LayoutAnimationConfig>
        {weightLog.sheet}
      </ScrollView>
      <UndoPill bottom={undoBottom} />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  top: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.md },
  value: { fontSize: 56, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 24, fontWeight: '600', letterSpacing: 0 },
  when: { fontSize: 15, textAlign: 'center', fontVariant: ['tabular-nums'] },
  // The heading is a 44pt target round its title: the margins take that room back out of the gaps.
  section: { gap: spacing.sm, marginTop: -spacing.sm },
  // The menu is as wide as its title, not the page.
  heading: { flexDirection: 'row', marginBottom: -spacing.sm },
  range: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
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
