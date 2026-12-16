import { router, useIsFocused } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BodyMap } from '@/components/body/body-map';
import { GradientHeader, StatusBarCover, useScrolledPast, useTabPagePadding } from '@/components/gradient-header';
import { Icon } from '@/components/icon';
import { LiftTiles } from '@/components/lift-tiles';
import { SectionHeading } from '@/components/section-heading';
import { tapTarget } from '@/components/tap-target';
import { WeightCard } from '@/components/weight-card';
import { YearGrid } from '@/components/year-grid';
import { radius, spacing, useColors } from '@/constants/theme';
import { listBodyWeight } from '@/db/body-weight';
import { listLifts } from '@/db/lifts';
import { getPlannedNames } from '@/db/schedule';
import { useQuery, useSettings, workoutTables } from '@/db/use-query';
import { listTrainingLog } from '@/db/workouts';
import { addDays, startOfDay, startOfWeek } from '@/lib/days';
import {
  countByMonth,
  daysTrained,
  plannedAhead,
  startOfMonth,
  weekCount,
  workoutsByDay,
  yearMonths,
} from '@/lib/training';
import { useNow } from '@/lib/use-now';

/** How far back the lifts go. */
const LIFT_WEEKS = 4;

const openMonth = (month: number) =>
  router.push({ pathname: '/profile/calendar', params: { month: String(month) } });

export default function ProfileTab() {
  const c = useColors();
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const focused = useIsFocused();
  const settings = useSettings();
  const log = useQuery(listTrainingLog, [], { tables: workoutTables, paused: !focused });
  const planned = useQuery(getPlannedNames, [], { tables: ['schedule', 'template'], paused: !focused });
  const since = addDays(today, 1 - 7 * LIFT_WEEKS);
  const lifts = useQuery((db) => listLifts(db, since, addDays(today, -6)), [today], {
    tables: workoutTables,
    paused: !focused,
  });
  const weights = useQuery(listBodyWeight, [], { tables: ['body_weight'], paused: !focused });
  const { covered, scrolledPast, onLayout, onScroll } = useScrolledPast();
  const pagePadding = useTabPagePadding();
  const byDay = useMemo(() => workoutsByDay(log ?? []), [log]);
  const ahead = useMemo(() => plannedAhead(planned ?? new Map(), byDay, today), [planned, byDay, today]);
  const counts = useMemo(() => countByMonth(log ?? []), [log]);

  if (!settings || !log || !planned || !lifts || !weights) return null;

  const hours = log.reduce((sum, e) => sum + (e.ended_at - e.started_at), 0) / 3_600_000;
  const year = new Date(today).getFullYear();
  const thisYear = log.filter((e) => new Date(e.started_at).getFullYear() === year).length;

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
            <Stat label="This Week" value={weekCount(daysTrained(log, startOfWeek(today)).size, planned.size)} />
            <Stat label="Hours" value={Math.round(hours).toLocaleString()} />
          </View>
        </GradientHeader>

        <View style={styles.below}>
          <BodyMap />

          {lifts.length > 0 && (
            <View style={styles.section}>
              <SectionHeading title="Lifts" detail={`Est. 1RM · ${LIFT_WEEKS} Weeks`} />
              <LiftTiles lifts={lifts} start={since} end={now} unit={settings.unit} />
            </View>
          )}

          <View style={styles.section}>
            <SectionHeading
              title={String(year)}
              detail={`${thisYear} ${thisYear === 1 ? 'workout' : 'workouts'}`}
              onPress={() => router.push('/profile/calendar')}
            />
            <View style={[styles.year, { backgroundColor: c.surface }]}>
              <YearGrid
                months={yearMonths(today)}
                columns={4}
                today={today}
                trained={byDay}
                planned={ahead}
                counts={counts}
                first={startOfMonth(log[0]?.started_at ?? today)}
                onPick={openMonth}
              />
            </View>
          </View>

          <WeightCard entries={weights} unit={settings.unit} today={today} />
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
  below: { paddingHorizontal: spacing.md, gap: spacing.lg },
  section: { gap: spacing.sm },
  year: {
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderRadius: radius.group,
    borderCurve: 'continuous',
  },
});
