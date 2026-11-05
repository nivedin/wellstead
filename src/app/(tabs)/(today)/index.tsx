import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';

import { DayBars } from '@/components/day-bars';
import { GradientHeader, StatusBarCover, useScrolledPast } from '@/components/gradient-header';
import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { Ring } from '@/components/ring';
import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';
import { Stat } from '@/components/stat';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { radius, spacing, useColors } from '@/constants/theme';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { deleteWater, listWater, logWater, waterByDay } from '@/db/water';
import { countWorkouts } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { fromDisplayWater, glassMl, toDisplayWater, waterUnit } from '@/lib/units';
import { scheduleWaterReminders } from '@/lib/water-reminders';
import { useNow } from '@/lib/use-now';

/** The amounts a long-press on + Glass offers, in the display unit. */
const amounts = { ml: [100, 200, 250, 330, 500, 750, 1000], 'fl oz': [4, 6, 8, 12, 16, 20, 24, 32] };

export default function TodayTab() {
  const db = useSQLiteContext();
  const c = useColors();
  // Once a minute is enough to roll over at midnight.
  const today = startOfDay(useNow(true, 60_000));
  const settings = useQuery(getSettings, []);
  const drinks = useQuery((db) => listWater(db, today), [today]);
  const week = useQuery((db) => waterByDay(db, today), [today]);
  const workouts = useQuery((db) => countWorkouts(db, today), [today]);
  const { scrolledPast, onLayout, onScroll } = useScrolledPast();
  const pressed = useSharedValue(0);
  const [amountsOpen, setAmountsOpen] = useState(false);

  if (!settings || !drinks || !week || !workouts) return null;

  const unit = settings.unit;
  const water = waterUnit(unit);
  const show = (ml: number) => toDisplayWater(ml, unit).toLocaleString();
  const total = drinks.reduce((sum, d) => sum + d.ml, 0);

  const log = async (ml: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await logWater(db, ml);
    // The first drink is when reminders ask for permission.
    scheduleWaterReminders(db, { ask: true });
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.content} scrollEventThrottle={16} onScroll={onScroll}>
        <Stack.Screen options={{ headerShown: false }} />
        <GradientHeader title="Today" pressed={pressed} onLayout={onLayout}>
          <Text style={styles.date}>
            {new Date(today).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </Text>
          <PressScale
            pressed={pressed}
            onPress={() => log(glassMl(unit))}
            onLongPress={() => setAmountsOpen(true)}
            style={styles.pill}>
            <Text style={[styles.pillText, { color: c.accentFill }]}>+ Glass</Text>
          </PressScale>
        </GradientHeader>

        <View style={styles.below}>
          <View style={[styles.card, styles.clip, { backgroundColor: c.surface }]}>
            <Text style={[styles.cardTitle, { color: c.text }]}>Water</Text>
            <View style={styles.progress}>
              <Ring progress={total / settings.water_goal_ml} size={116} color={c.accent} track={c.accentTint}>
                <Text style={[styles.ringValue, { color: c.text }]}>{show(total)}</Text>
                <Text style={[styles.ringGoal, { color: c.textSecondary }]}>
                  / {show(settings.water_goal_ml)} {water}
                </Text>
              </Ring>
              <DayBars days={week.map((d) => ({ day: d.day, value: d.ml }))} goal={settings.water_goal_ml} />
            </View>
            {drinks.length > 0 && (
              <View style={styles.drinks}>
                {drinks.map((drink) => (
                  <SwipeToDelete
                    key={drink.id}
                    onDelete={async () => {
                      await deleteWater(db, drink.id);
                      scheduleWaterReminders(db);
                    }}>
                    <View style={[styles.drink, { borderTopColor: c.separator }]}>
                      <Text style={[styles.drinkTime, { color: c.textSecondary }]}>
                        {new Date(drink.logged_at).toLocaleTimeString(undefined, {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </Text>
                      <Text style={[styles.drinkAmount, { color: c.text }]}>
                        {show(drink.ml)} {water}
                      </Text>
                    </View>
                  </SwipeToDelete>
                ))}
              </View>
            )}
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.navigate('/train')}
            style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
            <View style={styles.cardHeading}>
              <Text style={[styles.cardTitle, { color: c.text }]}>Workout</Text>
              <Icon ios="chevron.right" android="chevron_right" size={18} color={c.textSecondary} />
            </View>
            <View style={styles.stats}>
              <Stat style={styles.stat} label="Today" value={workouts.today > 0 ? 'Done' : '–'} />
              <Stat style={styles.stat} label="This Week" value={String(workouts.week)} />
            </View>
          </Pressable>
        </View>
      </ScrollView>
      <StatusBarCover scrolledPast={scrolledPast} />

      <Sheet visible={amountsOpen} onClose={() => setAmountsOpen(false)} title="Add Water">
        <SheetGroup>
          {amounts[water].map((amount, i) => (
            <SheetRow
              key={amount}
              title={`${amount.toLocaleString()} ${water}`}
              separator={i > 0}
              onPress={() => {
                setAmountsOpen(false);
                log(fromDisplayWater(amount, unit));
              }}
            />
          ))}
        </SheetGroup>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xl },
  date: { color: 'rgba(255, 255, 255, 0.75)', fontSize: 17, fontWeight: '500', marginTop: 2 },
  pill: {
    marginTop: 64,
    height: 58,
    borderRadius: 29,
    borderCurve: 'continuous',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontSize: 18, fontWeight: '700' },
  below: { paddingHorizontal: spacing.md, gap: spacing.md },
  card: { borderRadius: radius.group, borderCurve: 'continuous', padding: spacing.md, gap: spacing.md },
  // Rows swiped away slide under the rounded corners.
  clip: { overflow: 'hidden' },
  cardHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 20, fontWeight: '700' },
  progress: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  ringValue: { fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  ringGoal: { fontSize: 13, fontVariant: ['tabular-nums'] },
  drinks: { marginHorizontal: -spacing.md, marginBottom: -spacing.md },
  drink: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  drinkTime: { fontSize: 16, fontVariant: ['tabular-nums'] },
  drinkAmount: { fontSize: 16, fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row' },
  stat: { width: '50%' },
});
