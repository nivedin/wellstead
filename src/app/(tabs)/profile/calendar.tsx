import { FlashList } from '@shopify/flash-list';
import { router, useIsFocused } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useTabPagePadding } from '@/components/gradient-header';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { radius, spacing, useColors } from '@/constants/theme';
import { useQuery, workoutTables } from '@/db/use-query';
import { listTrainingLog } from '@/db/workouts';
import { startOfDay, weekdayNames } from '@/lib/days';
import {
  monthsBetween,
  monthWeeks,
  restDays,
  weekStreak,
  workoutsByDay,
  type TrainingEntry,
} from '@/lib/training';
import { useNow } from '@/lib/use-now';

/** The size of a workout's name under its day. */
const NAME = 10;

const openWorkout = (id: string) => router.push({ pathname: '/profile/workout/[id]', params: { id } });

/** Every month since the first workout, ending on this one. */
export default function CalendarScreen() {
  const c = useColors();
  const today = startOfDay(useNow(true, 60_000));
  const log = useQuery(listTrainingLog, [], { tables: workoutTables, paused: !useIsFocused() });
  const pagePadding = useTabPagePadding();
  const byDay = useMemo(() => workoutsByDay(log ?? []), [log]);
  const months = useMemo(() => monthsBetween(log?.[0]?.started_at ?? today, today), [log, today]);
  // In the language the months are in.
  const weekdays = useMemo(() => weekdayNames(), []);

  if (!log) return null;

  const rest = restDays(log, today);

  return (
    <View style={[styles.page, { backgroundColor: c.background }]}>
      {rest !== null && (
        <View style={styles.summary}>
          <View style={styles.fact}>
            <Icon ios="flame.fill" android="local_fire_department" size={18} color={c.accent} />
            <Text style={[styles.factText, { color: c.text }]}>{weekStreak(log, today)} week streak</Text>
          </View>
          <View style={styles.fact}>
            <Icon ios="moon.fill" android="bedtime" size={18} color={c.accent} />
            <Text style={[styles.factText, { color: c.text }]}>
              {rest} rest {rest === 1 ? 'day' : 'days'}
            </Text>
          </View>
        </View>
      )}
      <View style={[styles.weekdays, { borderBottomColor: c.separator }]}>
        {weekdays.map((day) => (
          <Text key={day} style={[styles.weekday, { color: c.textSecondary }]}>
            {day}
          </Text>
        ))}
      </View>
      <FlashList
        data={months}
        extraData={byDay}
        keyExtractor={String}
        maintainVisibleContentPosition={{ startRenderingFromBottom: true }}
        contentContainerStyle={{ paddingBottom: pagePadding }}
        renderItem={({ item }) => <Month month={item} today={today} byDay={byDay} />}
      />
    </View>
  );
}

function Month({ month, today, byDay }: { month: number; today: number; byDay: Map<number, TrainingEntry[]> }) {
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  // Already as small as text goes: a smaller text size leaves the names at 10pt.
  const nameSize = NAME / Math.min(fontScale, 1);
  return (
    <View style={styles.month}>
      <Text style={[styles.monthTitle, { color: c.text }]}>
        {new Date(month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
      </Text>
      {monthWeeks(month).map((week, i) => (
        <View key={i} style={styles.week}>
          {week.map((day, j) => (
            <View key={j} style={styles.cell}>
              {day !== null && (
                <Day day={day} isToday={day === today} workouts={byDay.get(day) ?? []} nameSize={nameSize} />
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function Day({
  day,
  isToday,
  workouts,
  nameSize,
}: {
  day: number;
  isToday: boolean;
  workouts: TrainingEntry[];
  nameSize: number;
}) {
  const c = useColors();
  const date = new Date(day);
  const trained = workouts.length > 0;

  const face = (
    <View style={styles.day}>
      <View style={[styles.circle, trained && { backgroundColor: c.accentFill }]}>
        <Text
          // It sits in a circle that stays its size.
          maxFontSizeMultiplier={1.4}
          style={[
            styles.date,
            { color: trained ? c.onAccent : isToday ? c.accent : c.text },
            isToday && styles.today,
          ]}>
          {date.getDate()}
        </Text>
      </View>
      {trained && (
        <Text
          style={[styles.name, { color: c.textSecondary, fontSize: nameSize }]}
          numberOfLines={1}>
          {workouts.length > 1 ? `×${workouts.length}` : workouts[0].name}
        </Text>
      )}
    </View>
  );

  if (!trained) return face;
  if (workouts.length === 1) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}, ${workouts[0].name}`}
        onPress={() => openWorkout(workouts[0].id)}>
        {face}
      </Pressable>
    );
  }
  return (
    <Menu
      fill
      title={date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      actions={workouts.map((w) => ({ title: w.name, onPress: () => openWorkout(w.id) }))}>
      {face}
    </Menu>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  summary: { flexDirection: 'row', paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  fact: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  factText: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  weekdays: { flexDirection: 'row', paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  weekday: { flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '600' },
  month: { paddingHorizontal: spacing.sm, paddingTop: spacing.lg },
  monthTitle: { fontSize: 20, fontWeight: '700', paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  week: { flexDirection: 'row' },
  // At least this tall, so a larger text size grows the row and the name isn't cut off.
  cell: { flex: 1, minHeight: 62 },
  day: { alignItems: 'center', paddingHorizontal: 2 },
  circle: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  date: { fontSize: 16, fontVariant: ['tabular-nums'] },
  today: { fontWeight: '700' },
  name: { marginTop: 2 },
});
