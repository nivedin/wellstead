import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import { GoalDays, GoalRing, GoalWeek } from '@/components/goal';
import { WaterGoalMenu } from '@/components/goal-rows';
import { useUndoBottom } from '@/components/gradient-header';
import { PressScale } from '@/components/press-scale';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { UndoPill } from '@/components/undo-pill';
import { useWaterLog } from '@/components/water-log';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { radius, spacing, useColors } from '@/constants/theme';
import { useQuery, useSettings } from '@/db/use-query';
import { deleteWater, listWater, restoreWater, waterByDay } from '@/db/water';
import { startOfDay } from '@/lib/days';
import { glassMl, toDisplayWater, waterUnit } from '@/lib/units';
import { clearUndo, offerUndo } from '@/lib/undo';
import { useNow } from '@/lib/use-now';
import { scheduleWaterReminders } from '@/lib/water-reminders';

/**
 * Today's water, or with `day`, a day before it: opened from Last 30 Days to put that day right.
 * The layout titles that one by its date.
 */
export default function WaterScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const barPadding = useWorkoutBarPadding();
  const undoBottom = useUndoBottom();
  const today = startOfDay(useNow(true, 60_000));
  const params = useLocalSearchParams<{ day?: string }>();
  const asked = Number(params.day);
  const day = asked > 0 && asked < today ? startOfDay(asked) : today;
  const past = day !== today;
  const settings = useSettings();
  const drinks = useQuery((db) => listWater(db, day), [day], { tables: ['water'] });
  const month = useQuery((db) => waterByDay(db, today, 30), [today], { tables: ['water'] });
  const water = useWaterLog(settings?.unit ?? 'kg', past ? day : undefined);

  // An offer to undo belongs to the page it was made on.
  useEffect(() => clearUndo, []);

  if (!settings) {
    return <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: c.background }} />;
  }

  const unit = waterUnit(settings.unit);
  const format = (ml: number) => toDisplayWater(ml, settings.unit).toLocaleString();
  const days = month?.map((d) => ({ day: d.day, value: d.ml }));
  const goal = settings.water_goal_ml;

  const remove = async (id: string) => {
    await deleteWater(db, id);
    scheduleWaterReminders(db);
    offerUndo(async () => {
      await restoreWater(db, id);
      scheduleWaterReminders(db);
    });
  };

  return (
    <>
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + barPadding }]}>
        <View style={styles.top}>
          <GoalRing
            today={drinks?.reduce((sum, drink) => sum + drink.ml, 0)}
            goal={goal}
            format={format}
            unit={unit}
            wrapGoal={(line) => (
              <WaterGoalMenu settings={settings} hitSlop={14}>
                {line}
              </WaterGoalMenu>
            )}
          />
          <PressScale
            onPress={() => water.log(glassMl(settings.unit))}
            onLongPress={water.chooseAmount}
            {...water.otherAmounts}
            style={[styles.add, { backgroundColor: c.accentFill }]}>
            <Text style={[styles.addText, { color: c.onAccent }]}>+ Glass</Text>
          </PressScale>
        </View>

        {/* Mounted with the drinks already there, so only one logged later fades in. */}
        {drinks && (
          <LayoutAnimationConfig skipEntering>
            {drinks.length > 0 && (
              <View style={styles.section}>
                {!past && <Text style={[styles.title, { color: c.text }]}>Today</Text>}
                <View style={[styles.card, { backgroundColor: c.surface }]}>
                  {drinks.map((drink, i) => {
                    const time = new Date(drink.logged_at).toLocaleTimeString(undefined, {
                      hour: 'numeric',
                      minute: '2-digit',
                    });
                    const amount = `${format(drink.ml)} ${unit}`;
                    return (
                      <SwipeToDelete key={drink.id} label={`${time}, ${amount}`} onDelete={() => remove(drink.id)}>
                        <View
                          style={[
                            styles.drink,
                            i > 0 && { borderTopColor: c.separator, borderTopWidth: StyleSheet.hairlineWidth },
                          ]}>
                          <Text style={[styles.drinkText, { color: c.textSecondary }]}>{time}</Text>
                          <Text style={[styles.drinkText, { color: c.text }]}>{amount}</Text>
                        </View>
                      </SwipeToDelete>
                    );
                  })}
                </View>
              </View>
            )}
          </LayoutAnimationConfig>
        )}

        {!past && days && (
          <>
            <GoalWeek days={days.slice(-7)} goal={goal} format={format} unit={unit} />
            <GoalDays
              title="Last 30 Days"
              days={days}
              goal={goal}
              format={format}
              unit={unit}
              onOpen={(opened) => router.push({ pathname: '/water', params: { day: String(opened) } })}
            />
          </>
        )}
        {water.amountSheet}
      </ScrollView>
      <UndoPill bottom={undoBottom} />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  top: { alignItems: 'center', gap: spacing.lg, paddingTop: spacing.sm },
  add: {
    alignSelf: 'stretch',
    height: 52,
    borderRadius: radius.pill,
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
