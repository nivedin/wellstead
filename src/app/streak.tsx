import { router, Stack } from 'expo-router';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarPicture } from '@/components/bar/bar-picture';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
import { getSchedule } from '@/db/schedule';
import { getStreak, getWeekWorkouts, streakTables } from '@/db/streak';
import { listTemplates } from '@/db/templates';
import { useActiveWorkout, useQuery } from '@/db/use-query';
import { addDays, startOfDay, startOfWeek, weekdayName } from '@/lib/days';
import { barLoad, milestonePlates, streakHeadline, weekRows } from '@/lib/streak';
import { startPick, useBegin } from '@/lib/use-begin';
import { useNow } from '@/lib/use-now';
import { useUpNext } from '@/lib/use-up-next';

const MEDAL = 116;

/** The streak: the bar, the next step with what starts it, this week's workouts, and the plates earned to keep. */
export default function StreakScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const monday = startOfWeek(today);
  const streak = useQuery((db) => getStreak(db, Date.now()), [today], { tables: streakTables, keep: true });
  const workouts = useQuery((db) => getWeekWorkouts(db, monday), [monday], { tables: streakTables });
  const schedule = useQuery(getSchedule, [], { tables: ['schedule'] });
  const templates = useQuery(listTemplates, [], { tables: ['template', 'template_exercise', 'template_set'] });
  const active = useActiveWorkout();
  const pick = useUpNext(now, today);
  const begin = useBegin();

  if (!streak || !workouts || !schedule || !templates || active === undefined || pick === undefined) return null;

  const { number, unit, line } = streakHeadline(streak);
  const planned = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).flatMap((day) => {
    const template = templates.find((t) => t.id === schedule.get(new Date(day).getDay()));
    return template ? [{ day, template_id: template.id, name: template.name }] : [];
  });
  const rows = weekRows(workouts, planned, today, streak.complete);
  const plates = milestonePlates(streak);
  const trainedToday = workouts.some((w) => startOfDay(w.at) === today);
  const tall = Math.min(width * 0.95, 420);

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}>
      <Stack.Screen options={{ title: '' }} />
      <BarPicture what={barLoad(streak)} width={width} height={tall} />

      <View style={styles.inset}>
        <View accessible accessibilityRole="header" accessibilityLabel={`${number} ${unit}, ${line}`}>
          <View style={styles.count}>
            <Text style={[styles.number, { color: c.text }]} maxFontSizeMultiplier={1.1}>
              {number}
            </Text>
            <Text style={[styles.unit, { color: c.text }]} maxFontSizeMultiplier={1.3}>
              {unit}
            </Text>
          </View>
          <Text style={[styles.line, { color: c.accent }]}>{line}</Text>
        </View>

        {active ? (
          <Button title="Continue Workout" onPress={() => router.push('/workout')} style={styles.start} />
        ) : (
          // One a day is the plan; after it, Today has the rest.
          !trainedToday && (
            <Button
              title={`Start ${pick?.template?.name ?? pick?.plan?.name ?? 'Workout'}`}
              onPress={() => begin(startPick(pick))}
              style={styles.start}
            />
          )
        )}

        {rows.length > 0 && (
          <View style={styles.section}>
            <Text accessibilityRole="header" style={[styles.heading, { color: c.text }]}>
              This Week
            </Text>
            {rows.map((row, i) => (
              <View
                key={i}
                accessible
                accessibilityLabel={`${weekdayName(new Date(row.day).getDay(), 'long')}, ${row.name}${row.done ? ', done' : ''}`}
                style={styles.day}>
                <Text style={[styles.weekday, { color: c.textSecondary }]} maxFontSizeMultiplier={1.4}>
                  {weekdayName(new Date(row.day).getDay())}
                </Text>
                <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                  {row.name}
                </Text>
                {row.done && <Icon ios="checkmark" android="check" size={18} weight="bold" color={c.accent} />}
              </View>
            ))}
          </View>
        )}

        <Text accessibilityRole="header" style={[styles.heading, styles.section, { color: c.text }]}>
          Plates
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.plates}>
        {plates.map((plate) => (
          <View key={plate.weeks} accessible style={styles.plate}>
            <BarPicture
              what={{ medal: plate.weeks }}
              width={MEDAL}
              height={MEDAL}
              style={!plate.earned && styles.ahead}
            />
            <Text style={[styles.plateWeeks, { color: c.text }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
              {plate.weeks} weeks
            </Text>
            <Text
              style={[styles.plateLine, { color: plate.earned ? c.accent : c.textSecondary }]}
              maxFontSizeMultiplier={1.3}
              numberOfLines={1}>
              {plate.earned ? 'Earned' : `${plate.toGo} to go`}
            </Text>
          </View>
        ))}
      </ScrollView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: spacing.lg },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  number: { fontSize: 128, lineHeight: 132, fontWeight: '700', letterSpacing: -5, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 34, fontWeight: '700', letterSpacing: -0.5 },
  line: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  start: { minHeight: 56, marginTop: 28 },
  section: { marginTop: 40 },
  heading: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  day: { flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: spacing.sm },
  weekday: { minWidth: 52, fontSize: 17 },
  name: { flex: 1, fontSize: 17, fontWeight: '600' },
  plates: { paddingHorizontal: spacing.lg, paddingTop: 12, gap: 14 },
  plate: { width: MEDAL, alignItems: 'center' },
  ahead: { opacity: 0.45 },
  plateWeeks: { marginTop: spacing.sm, fontSize: 17, fontWeight: '600' },
  plateLine: { marginTop: 2, fontSize: 15 },
});
