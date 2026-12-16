import * as Haptics from 'expo-haptics';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { useTabPagePadding } from '@/components/gradient-header';
import { Icon } from '@/components/icon';
import { DayLead, ListGroup, ListRow } from '@/components/list-row';
import { SectionHeading } from '@/components/section-heading';
import { YearGrid } from '@/components/year-grid';
import { radius, spacing, useColors } from '@/constants/theme';
import { getPlannedNames } from '@/db/schedule';
import type { Unit } from '@/db/types';
import { useQuery, useSettings, workoutTables } from '@/db/use-query';
import { listHistory, type WorkoutSummary } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { fadeIn } from '@/lib/motion';
import { addMonths, countByMonth, monthGains, monthTotals, plannedAhead, startOfMonth, yearMonths } from '@/lib/training';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';
import { useNow } from '@/lib/use-now';

const seconds = (w: WorkoutSummary) => ((w.ended_at ?? w.started_at) - w.started_at) / 1000;

const plus = (gain: number | null, show: (n: number) => string) => (gain === null ? null : `+${show(gain)}`);

/** A year of months, and the chosen month's totals and workouts. */
export default function CalendarScreen() {
  const c = useColors();
  const today = startOfDay(useNow(true, 60_000));
  const focused = useIsFocused();
  const settings = useSettings();
  const history = useQuery(listHistory, [], { tables: workoutTables, paused: !focused });
  const planned = useQuery(getPlannedNames, [], { tables: ['schedule', 'template'], paused: !focused });
  // Profile's year opens on the month tapped there.
  const { month } = useLocalSearchParams<{ month?: string }>();
  const [picked, setPicked] = useState(() => startOfMonth(Number(month) || today));
  const pagePadding = useTabPagePadding();
  const trained = useMemo(() => new Set((history ?? []).map((w) => startOfDay(w.started_at))), [history]);
  const ahead = useMemo(() => plannedAhead(planned ?? new Map(), trained, today), [planned, trained, today]);
  const counts = useMemo(() => countByMonth(history ?? []), [history]);
  const pick = useCallback((to: number) => {
    Haptics.selectionAsync();
    setPicked(to);
  }, []);

  if (!settings || !history || !planned) return null;

  const thisMonth = startOfMonth(today);
  // Newest first, so the first workout is last.
  const first = startOfMonth(history.length > 0 ? history[history.length - 1].started_at : today);
  // A month that can't be chosen, from before the first workout or since deleted, gives way to the nearest that can.
  const chosen = Math.min(Math.max(picked, first), thisMonth);
  const year = new Date(chosen).getFullYear();
  const firstYear = new Date(first).getFullYear();
  const thisYear = new Date(today).getFullYear();

  const inYear = history.filter((w) => new Date(w.started_at).getFullYear() === year);
  const yearSeconds = inYear.reduce((sum, w) => sum + seconds(w), 0);
  const summary = [
    `${inYear.length} ${inYear.length === 1 ? 'workout' : 'workouts'}`,
    yearSeconds > 0 && formatHoursMinutes(yearSeconds),
  ]
    .filter(Boolean)
    .join(' · ');

  // This month in this year; another year opens on its last month with a workout.
  const goToYear = (to: number) => {
    Haptics.selectionAsync();
    const months = yearMonths(new Date(to, 0, 1).getTime()).filter((m) => m >= first && m <= thisMonth);
    if (months.length === 0) return;
    const trainedIn = months.filter((m) => counts.has(m));
    setPicked(to === thisYear ? thisMonth : (trainedIn[trainedIn.length - 1] ?? months[months.length - 1]));
  };

  const unit = settings.unit;
  const volume = (kg: number) => `${Math.round(toDisplayWeight(kg, unit)).toLocaleString()} ${unit}`;
  const totals = monthTotals(history, chosen);
  const gains = monthGains(totals, monthTotals(history, addMonths(chosen, -1)));
  const workouts = history.filter((w) => w.started_at >= chosen && w.started_at < addMonths(chosen, 1));

  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={{ paddingBottom: pagePadding }}>
      <View style={styles.year}>
        <View style={styles.yearText}>
          <Text style={[styles.yearTitle, { color: c.text }]}>{String(year)}</Text>
          <Text style={[styles.summary, { color: c.textSecondary }]}>{summary}</Text>
        </View>
        {firstYear < thisYear && (
          <View style={styles.yearButtons}>
            <YearButton to={year - 1} back enabled={year > firstYear} onPress={goToYear} />
            <YearButton to={year + 1} enabled={year < thisYear} onPress={goToYear} />
          </View>
        )}
      </View>

      <View style={styles.grid}>
        <YearGrid
          months={yearMonths(chosen)}
          columns={3}
          today={today}
          trained={trained}
          planned={ahead}
          counts={counts}
          first={first}
          chosen={chosen}
          onPick={pick}
        />
      </View>

      <LayoutAnimationConfig skipEntering>
        <Animated.View key={chosen} entering={fadeIn(150)} style={styles.month}>
          <SectionHeading title={new Date(chosen).toLocaleDateString(undefined, { month: 'long' })} />
          <View style={styles.totals}>
            <View style={styles.totalsRow}>
              <Total label="Workouts" value={String(totals.workouts)} gain={plus(gains.workouts, String)} />
              <Total
                label="Time"
                value={formatHoursMinutes(totals.seconds)}
                gain={plus(gains.seconds, formatHoursMinutes)}
              />
            </View>
            <View style={styles.totalsRow}>
              <Total label="Volume" value={volume(totals.volumeKg)} gain={plus(gains.volumeKg, volume)} />
              <Total label="New Bests" value={String(totals.bests)} gain={plus(gains.bests, String)} />
            </View>
          </View>
          {workouts.length > 0 && (
            <ListGroup style={styles.list}>
              {workouts.map((w, i) => (
                <WorkoutRow key={w.id} workout={w} unit={unit} first={i === 0} />
              ))}
            </ListGroup>
          )}
        </Animated.View>
      </LayoutAnimationConfig>
    </ScrollView>
  );
}

function YearButton({
  to,
  back = false,
  enabled,
  onPress,
}: {
  to: number;
  back?: boolean;
  enabled: boolean;
  onPress: (year: number) => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={String(to)}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={() => onPress(to)}
      style={({ pressed }) => [
        styles.yearButton,
        { backgroundColor: c.surface, opacity: enabled ? (pressed ? 0.6 : 1) : 0.4 },
      ]}>
      <Icon
        ios={back ? 'chevron.left' : 'chevron.right'}
        android={back ? 'chevron_left' : 'chevron_right'}
        size={17}
        weight="semibold"
        color={c.text}
      />
    </Pressable>
  );
}

/** One of the month's totals, with what it gained on the month before. */
function Total({ label, value, gain }: { label: string; value: string; gain: string | null }) {
  const c = useColors();
  return (
    <View
      accessible
      accessibilityLabel={gain ? `${label}, ${value}, ${gain}` : `${label}, ${value}`}
      style={[styles.total, { backgroundColor: c.surface }]}>
      <View style={styles.totalTop}>
        <Text style={[styles.totalLabel, { color: c.textSecondary }]} numberOfLines={1}>
          {label}
        </Text>
        {gain && (
          <Text style={[styles.gain, { color: c.onTint }]} numberOfLines={1}>
            {gain}
          </Text>
        )}
      </View>
      <Text style={[styles.totalValue, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {value}
      </Text>
    </View>
  );
}

function WorkoutRow({ workout: w, unit, first }: { workout: WorkoutSummary; unit: Unit; first: boolean }) {
  const c = useColors();
  const time = formatHoursMinutes(seconds(w));
  const detail = w.volume_kg > 0 ? `${time} · ${Math.round(toDisplayWeight(w.volume_kg, unit)).toLocaleString()} ${unit}` : time;
  const bests = w.record_count === 0 ? null : w.record_count === 1 ? 'New Best' : `${w.record_count} New Bests`;
  const day = new Date(w.started_at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <ListRow
      lead={<DayLead at={w.started_at} />}
      first={first}
      label={[day, w.name, detail, bests].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/profile/workout/[id]', params: { id: w.id } })}>
      <View style={styles.rowText}>
        <Text style={[styles.rowName, { color: c.text }]} numberOfLines={1}>
          {w.name}
        </Text>
        <Text style={[styles.rowDetail, { color: c.textSecondary }]} numberOfLines={1}>
          {detail}
        </Text>
      </View>
      {bests && (
        <View style={[styles.chip, { backgroundColor: c.accentTint }]}>
          <Text style={[styles.chipText, { color: c.onTint }]} numberOfLines={1}>
            {bests}
          </Text>
        </View>
      )}
    </ListRow>
  );
}

const styles = StyleSheet.create({
  year: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: 14,
    paddingBottom: spacing.md,
  },
  yearText: { flexShrink: 1, gap: 2 },
  yearTitle: { fontSize: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  summary: { fontSize: 15, fontVariant: ['tabular-nums'] },
  yearButtons: { flexDirection: 'row', gap: spacing.xs },
  yearButton: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  grid: { paddingHorizontal: 12 },
  month: { paddingHorizontal: spacing.md, paddingTop: spacing.lg, gap: spacing.sm },
  totals: { gap: spacing.sm },
  totalsRow: { flexDirection: 'row', gap: spacing.sm },
  total: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 2,
    borderRadius: radius.group,
    borderCurve: 'continuous',
  },
  totalTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.xs },
  totalLabel: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
  gain: { flexShrink: 1, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  totalValue: { fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  list: { marginTop: spacing.sm },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { fontSize: 17, fontWeight: '600' },
  rowDetail: { fontSize: 15, fontVariant: ['tabular-nums'] },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  chipText: { fontSize: 13, fontWeight: '600' },
});
