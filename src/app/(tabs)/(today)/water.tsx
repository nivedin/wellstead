import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { GoalDays, GoalRing, GoalWeek } from '@/components/goal';
import { PressScale } from '@/components/press-scale';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { useWaterLog } from '@/components/water-log';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { radius, spacing, useColors } from '@/constants/theme';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { deleteWater, listWater, waterByDay } from '@/db/water';
import { startOfDay } from '@/lib/days';
import { glassMl, toDisplayWater, waterUnit } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { scheduleWaterReminders } from '@/lib/water-reminders';

export default function WaterScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const barPadding = useWorkoutBarPadding();
  const today = startOfDay(useNow(true, 60_000));
  const settings = useQuery(getSettings, []);
  const drinks = useQuery((db) => listWater(db, today), [today]);
  const month = useQuery((db) => waterByDay(db, today, 30), [today]);
  const water = useWaterLog(settings?.unit ?? 'kg');

  if (!settings || !drinks || !month) {
    return <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: c.background }} />;
  }

  const unit = waterUnit(settings.unit);
  const format = (ml: number) => toDisplayWater(ml, settings.unit).toLocaleString();
  const days = month.map((d) => ({ day: d.day, value: d.ml }));
  const goal = settings.water_goal_ml;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + barPadding }]}>
      <View style={styles.top}>
        <GoalRing today={days[days.length - 1].value} goal={goal} format={format} unit={unit} />
        <PressScale
          onPress={() => water.log(glassMl(settings.unit))}
          onLongPress={water.chooseAmount}
          style={[styles.add, { backgroundColor: c.accentFill }]}>
          <Text style={[styles.addText, { color: c.onAccent }]}>+ Glass</Text>
        </PressScale>
      </View>

      {drinks.length > 0 && (
        <View style={styles.section}>
          <Text style={[styles.title, { color: c.text }]}>Today</Text>
          <View style={[styles.card, { backgroundColor: c.surface }]}>
            {drinks.map((drink, i) => (
              <SwipeToDelete
                key={drink.id}
                onDelete={async () => {
                  await deleteWater(db, drink.id);
                  scheduleWaterReminders(db);
                }}>
                <View
                  style={[
                    styles.drink,
                    i > 0 && { borderTopColor: c.separator, borderTopWidth: StyleSheet.hairlineWidth },
                  ]}>
                  <Text style={[styles.drinkText, { color: c.textSecondary }]}>
                    {new Date(drink.logged_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                  </Text>
                  <Text style={[styles.drinkText, { color: c.text }]}>
                    {format(drink.ml)} {unit}
                  </Text>
                </View>
              </SwipeToDelete>
            ))}
          </View>
        </View>
      )}

      <GoalWeek days={days.slice(-7)} goal={goal} format={format} unit={unit} />
      <GoalDays title="Last 30 Days" days={days} goal={goal} format={format} unit={unit} />
      {water.amountSheet}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  top: { alignItems: 'center', gap: spacing.lg, paddingTop: spacing.sm },
  add: {
    alignSelf: 'stretch',
    height: 52,
    borderRadius: 26,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: { fontSize: 17, fontWeight: '700' },
  section: { gap: spacing.sm },
  title: { fontSize: 20, fontWeight: '700' },
  // Rows swiped away slide under the rounded corners.
  card: { borderRadius: radius.group, borderCurve: 'continuous', overflow: 'hidden' },
  drink: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: spacing.md,
  },
  drinkText: { fontSize: 16, fontVariant: ['tabular-nums'] },
});
