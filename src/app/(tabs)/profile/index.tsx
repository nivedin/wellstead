import { router, useIsFocused, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BodyMap } from '@/components/body/body-map';
import { Chip } from '@/components/chip';
import { GradientHeader, StatusBarCover, useScrolledPast, useTabPagePadding } from '@/components/gradient-header';
import { Icon, type IconName } from '@/components/icon';
import { Menu } from '@/components/menu';
import { ProgressChart } from '@/components/progress-chart';
import { tapTarget } from '@/components/tap-target';
import { radius, spacing, useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import { useQuery, useSettings, workoutTables } from '@/db/use-query';
import { listTrainingLog } from '@/db/workouts';
import { addDays, startOfDay, startOfWeek } from '@/lib/days';
import type { Point } from '@/lib/progress';
import { weeklyTotals, weekStreak, type TrainingMetric } from '@/lib/training';
import { formatHoursMinutes } from '@/lib/units';
import { useNow } from '@/lib/use-now';

const metrics: { id: TrainingMetric; title: string }[] = [
  { id: 'duration', title: 'Duration' },
  { id: 'volume', title: 'Volume' },
  { id: 'reps', title: 'Reps' },
];

const ranges = [
  { weeks: 13, title: 'Last 3 Months' },
  { weeks: 26, title: 'Last 6 Months' },
  { weeks: 52, title: 'Last Year' },
];

const tiles: { title: string; icon: IconName; href: Href }[] = [
  { title: 'Calendar', icon: { ios: 'calendar', android: 'calendar_month' }, href: '/profile/calendar' },
  { title: 'Body Weight', icon: { ios: 'scalemass', android: 'monitor_weight' }, href: '/profile/weight' },
];

const compact = (value: number) => (value >= 1000 ? `${Math.round(value / 100) / 10}k` : String(value));

function formatTotal(value: number, metric: TrainingMetric, unit: Unit) {
  if (metric === 'duration') return formatHoursMinutes(value * 3600);
  return `${Math.round(value).toLocaleString()} ${metric === 'volume' ? unit : 'reps'}`;
}

export default function ProfileTab() {
  const c = useColors();
  const today = startOfDay(useNow(true, 60_000));
  const settings = useSettings();
  const log = useQuery(listTrainingLog, [], { tables: workoutTables, paused: !useIsFocused() });
  const { covered, scrolledPast, onLayout, onScroll } = useScrolledPast();
  const pagePadding = useTabPagePadding();
  const [metric, setMetric] = useState<TrainingMetric>('duration');
  const [range, setRange] = useState(ranges[0]);
  const [scrubbed, setScrubbed] = useState<Point | null>(null);

  if (!settings || !log) return null;

  const unit = settings.unit;
  const thisWeek = startOfWeek(today);
  const start = addDays(thisWeek, -7 * (range.weeks - 1));
  const totals = weeklyTotals(log, metric, unit, start);
  const points = totals.map(({ week, total }) => ({ workout_id: String(week), at: week, value: total }));
  const shown = scrubbed ?? points.find((p) => p.at === thisWeek);
  const hours = log.reduce((sum, e) => sum + (e.ended_at - e.started_at), 0) / 3_600_000;

  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingBottom: pagePadding }}
        scrollEventThrottle={16}
        onScroll={onScroll}>
        <GradientHeader
          still={scrolledPast}
          title={settings.name || 'Profile'}
          onLayout={onLayout}
          actions={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={() => router.push('/settings')}
              style={styles.settings}>
              <Icon ios="gearshape" android="settings" color={c.onAccent} />
            </Pressable>
          }>
          <View style={styles.stats}>
            <Stat label="Workouts" value={log.length.toLocaleString()} />
            <Stat label="Week Streak" value={String(weekStreak(log, today))} />
            <Stat label="Hours" value={Math.round(hours).toLocaleString()} />
          </View>
        </GradientHeader>

        <View style={styles.below}>
          <BodyMap />

          <View style={styles.summary}>
            <Text style={[styles.total, { color: c.text }]} numberOfLines={1}>
              {formatTotal(shown?.value ?? 0, metric, unit)}{' '}
              <Text style={[styles.when, { color: c.textSecondary }]}>
                {scrubbed
                  ? new Date(scrubbed.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
                  : 'this week'}
              </Text>
            </Text>
            <Menu
              title="Show"
              actions={ranges.map((r) => ({ title: r.title, selected: r === range, onPress: () => setRange(r) }))}>
              <View style={styles.range}>
                <Text style={[styles.rangeTitle, { color: c.accent }]}>{range.title}</Text>
                <Icon ios="chevron.down" android="expand_more" size={14} color={c.accent} />
              </View>
            </Menu>
          </View>

          <ProgressChart
            points={points}
            bounds={{ start, end: addDays(thisWeek, 7) }}
            formatAxis={(v) => (metric === 'duration' ? `${v}h` : compact(v))}
            onSelect={setScrubbed}
          />

          <View style={styles.chips}>
            {metrics.map((m) => (
              <Chip key={m.id} title={m.title} selected={m.id === metric} onPress={() => setMetric(m.id)} />
            ))}
          </View>

          <View style={styles.tiles}>
            {tiles.map((tile) => (
              <Pressable
                key={tile.title}
                accessibilityRole="button"
                accessibilityLabel={tile.title}
                onPress={() => router.push(tile.href)}
                style={({ pressed }) => [styles.tile, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
                <Icon {...tile.icon} color={c.accent} />
                <Text style={[styles.tileTitle, { color: c.text }]} numberOfLines={1}>
                  {tile.title}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
      <StatusBarCover shown={covered} />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: c.onAccent }]}>{value}</Text>
      {/* Small text over the gradient's pale light: nothing fainter than white reads there. */}
      <Text style={[styles.statLabel, { color: c.onAccent }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  settings: tapTarget(22),
  stats: { flexDirection: 'row', marginTop: spacing.lg },
  stat: { flex: 1, gap: 2 },
  statValue: { fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 13, fontWeight: '600' },
  below: { paddingHorizontal: spacing.md, gap: spacing.md },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  total: { flexShrink: 1, fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  when: { fontSize: 15, fontWeight: '400' },
  range: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  rangeTitle: { fontSize: 15, fontWeight: '600' },
  chips: { flexDirection: 'row', gap: spacing.sm },
  tiles: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  tile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 64,
    paddingHorizontal: spacing.md,
    borderRadius: radius.group,
    borderCurve: 'continuous',
  },
  tileTitle: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
});
