import * as Haptics from 'expo-haptics';
import { router, useIsFocused } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useSharedValue } from 'react-native-reanimated';

import { Button } from '@/components/button';
import { GradientHeader, StatusBarCover, useScrolledPast, useTabPagePadding } from '@/components/gradient-header';
import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { GoalProgress } from '@/components/goal';
import { Stat } from '@/components/stat';
import { UpNext } from '@/components/up-next';
import { useWaterLog } from '@/components/water-log';
import { useWeightLog } from '@/components/weight-log';
import { radius, spacing, useColors } from '@/constants/theme';
import { listBodyWeight } from '@/db/body-weight';
import { getReviewCard } from '@/db/review';
import { useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import { waterByDay } from '@/db/water';
import { countWorkouts, startPlannedWorkout, startWorkout } from '@/db/workouts';
import { addDays, startOfDay, weekdayName } from '@/lib/days';
import { muscleLabel } from '@/lib/labels';
import { fadeIn } from '@/lib/motion';
import { plannedDay } from '@/lib/next-template';
import { stepsSource } from '@/lib/steps';
import { formatWeight, glassMl, toDisplayWater, waterUnit } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';
import { useUpNext } from '@/lib/use-up-next';
import { formatWeightChange, weightChange } from '@/lib/weight-change';

function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function TodayTab() {
  const db = useSQLiteContext();
  const c = useColors();
  // Once a minute is enough for the greeting and to roll over at midnight.
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const settings = useSettings();
  const week = useQuery((db) => waterByDay(db, today), [today], { tables: ['water'] });
  const workouts = useQuery((db) => countWorkouts(db, today), [today], { tables: ['workout'] });
  const active = useActiveWorkout();
  const pick = useUpNext(now, today, !useIsFocused());
  const weights = useQuery(listBodyWeight, [], { tables: ['body_weight'] });
  const review = useQuery((db) => getReviewCard(db, today), [today], {
    tables: ['weekly_review', 'workout', 'schedule', 'template', 'template_exercise', 'template_set'],
  });
  const steps = useSteps(today);
  const { covered, scrolledPast, onLayout, onPillLayout, onScroll } = useScrolledPast();
  const pagePadding = useTabPagePadding();
  const pressed = useSharedValue(0);
  const water = useWaterLog(settings?.unit ?? 'kg');
  const weightLog = useWeightLog(settings?.unit ?? 'kg', weights?.[0]?.kg);

  // The page stands as soon as there's a name and a unit; each card fills in when its own data comes.
  if (!settings) return null;

  const unit = settings.unit;
  const change = weights ? weightChange(weights, 30) : null;
  const next = pick?.template ?? pick?.plan ?? null;
  // A week with nothing in it, to draw the bars' places before they're read.
  const emptyWeek = Array.from({ length: 7 }, (_, i) => ({ day: addDays(today, i - 6), value: 0 }));

  const showWater = (ml: number) => toDisplayWater(ml, unit).toLocaleString();
  const waterGoal = `${showWater(settings.water_goal_ml)} ${waterUnit(unit)}`;
  // Whether steps are connected isn't known at first, or after a check that failed. The card keeps its
  // place unless steps were turned off here, so nothing below it moves when they arrive.
  const stepsCard =
    steps.access === null
      ? null
      : steps.access === 'connected' || (steps.access === undefined && settings.health_connected)
        ? 'steps'
        : 'connect';

  const stepsToday = steps.days?.[steps.days.length - 1].value;

  const startNext = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (pick?.plan) await startPlannedWorkout(db, pick.plan);
    else await startWorkout(db, pick?.template?.id ?? null);
    router.push('/workout');
  };

  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingBottom: pagePadding }}
        scrollEventThrottle={16}
        onScroll={onScroll}
        refreshControl={
          <RefreshControl
            refreshing={steps.refreshing}
            onRefresh={steps.refresh}
            tintColor={c.accent}
            colors={[c.accentFill]}
          />
        }>
        <GradientHeader
          still={scrolledPast}
          title={[greeting(new Date(now).getHours()), settings.name].filter(Boolean).join(', ')}
          pressed={pressed}
          onLayout={onLayout}>
          <Text style={styles.date}>
            {new Date(today).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </Text>
          <PressScale
            pressed={pressed}
            onPress={() => water.log(glassMl(unit))}
            onLongPress={water.chooseAmount}
            onLayout={onPillLayout}
            {...water.otherAmounts}
            style={[styles.pill, { backgroundColor: c.onAccent }]}>
            <Text style={[styles.pillText, { color: c.accentFill }]}>+ Glass</Text>
          </PressScale>
        </GradientHeader>

        <View style={styles.below}>
          <View style={[styles.card, { backgroundColor: c.surface }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.navigate('/train')}
              style={({ pressed }) => [styles.workoutSummary, { opacity: pressed ? 0.6 : 1 }]}>
              <CardHeading title="Workout" />
              <View style={styles.stats}>
                <Stat style={styles.stat} label="Today" value={workouts && workouts.today > 0 ? 'Done' : '–'} />
                <Stat style={styles.stat} label="This Week" value={workouts ? String(workouts.week) : '–'} />
              </View>
            </Pressable>
            {active === null && pick !== undefined && (
              <UpNext
                next={next}
                when={pick?.daysAway == null ? undefined : plannedDay(pick.daysAway, today)}
                reason={pick?.reason}
                onPress={startNext}
              />
            )}
            {/* Until it's known what's next, and whether a workout is running, Up Next's place is kept. */}
            {(active === undefined || (active === null && pick === undefined)) && <UpNextPlace />}
          </View>

          {review && (
            <Animated.View entering={fadeIn(200)}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/review')}
                style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
                <CardHeading title="Weekly Review" />
                <Text style={[styles.reviewLine, { color: review.flagged ? c.text : c.textSecondary }]} numberOfLines={1}>
                  {review.flagged
                    ? [
                        ...review.off.map((m) => muscleLabel[m]),
                        ...review.request.stalls.map((s) => review.request.exercises[s.exercise].name),
                        ...review.request.missed.map((d) => weekdayName(d, 'long')),
                      ].join(' · ')
                    : 'On Track'}
                </Text>
              </Pressable>
            </Animated.View>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={week ? `Water, ${showWater(week[week.length - 1].ml)} of ${waterGoal}` : 'Water'}
            onPress={() => router.push('/water')}
            style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
            <CardHeading title="Water" />
            <GoalProgress
              days={week ? week.map((d) => ({ day: d.day, value: d.ml })) : emptyWeek}
              pending={!week}
              goal={settings.water_goal_ml}
              format={showWater}
              unit={waterUnit(unit)}
            />
          </Pressable>

          {stepsCard === 'steps' && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                stepsToday === undefined
                  ? 'Steps'
                  : `Steps, ${stepsToday.toLocaleString()} of ${settings.step_goal.toLocaleString()}`
              }
              onPress={() => router.push('/steps')}
              style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
              <CardHeading title="Steps" />
              <GoalProgress
                days={steps.days ?? emptyWeek}
                pending={!steps.days}
                goal={settings.step_goal}
                format={(n) => n.toLocaleString()}
              />
            </Pressable>
          )}
          {stepsCard === 'connect' && (
            <View style={[styles.card, { backgroundColor: c.surface }]}>
              <Text style={[styles.cardTitle, { color: c.text }]}>Steps</Text>
              <Button title={`Connect ${stepsSource}`} variant="tinted" onPress={steps.connect} />
            </View>
          )}

          {weights && weights.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/weight')}
              style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
              <CardHeading title="Body Weight" />
              <View style={styles.stats}>
                <Stat style={styles.stat} label="Latest" value={`${formatWeight(weights[0].kg, unit)} ${unit}`} />
                <Stat
                  style={styles.stat}
                  label="30 Days"
                  value={change == null ? '–' : formatWeightChange(change, unit)}
                />
              </View>
            </Pressable>
          ) : (
            <View style={[styles.card, { backgroundColor: c.surface }]}>
              <Text style={[styles.cardTitle, { color: c.text }]}>Body Weight</Text>
              {/* The last card: it can take its shape late without moving another. */}
              {weights ? (
                <Button title="Log Weight" variant="tinted" onPress={weightLog.open} />
              ) : (
                <View style={styles.weightPlace} />
              )}
            </View>
          )}
        </View>
      </ScrollView>
      <StatusBarCover shown={covered} />
      {water.amountSheet}
      {weightLog.sheet}
    </>
  );
}

/**
 * Where Up Next goes, before there's one to show: the accent's tint at the size of a template's
 * card, so the cards below don't move when it arrives. Its lines are `UpNext`'s, unseen.
 */
function UpNextPlace() {
  const c = useColors();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.upNextPlace, { backgroundColor: c.accentTint }]}>
      <View style={styles.upNextLines}>
        <Text style={styles.upNextLabel}> </Text>
        <Text style={styles.upNextName}> </Text>
        <Text style={styles.upNextExercises}> </Text>
      </View>
      <View style={styles.upNextStart} />
    </View>
  );
}

/** A card's title, with a chevron: the card opens its own page. */
function CardHeading({ title }: { title: string }) {
  const c = useColors();
  return (
    <View style={styles.cardHeading}>
      <Text style={[styles.cardTitle, { color: c.text }]}>{title}</Text>
      <Icon ios="chevron.right" android="chevron_right" size={18} color={c.textSecondary} />
    </View>
  );
}

const styles = StyleSheet.create({
  date: { color: 'rgba(255, 255, 255, 0.75)', fontSize: 17, fontWeight: '500', marginTop: 2 },
  pill: {
    marginTop: 64,
    height: 58,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontSize: 18, fontWeight: '700' },
  below: { paddingHorizontal: spacing.md, gap: spacing.md },
  card: { borderRadius: radius.group, borderCurve: 'continuous', padding: spacing.md, gap: spacing.md },
  cardHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 20, fontWeight: '700' },
  workoutSummary: { gap: spacing.md },
  stats: { flexDirection: 'row' },
  stat: { width: '50%' },
  upNextPlace: {
    minHeight: 132,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    padding: spacing.md,
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  upNextLines: { gap: 2 },
  upNextLabel: { fontSize: 13, fontWeight: '600' },
  upNextName: { fontSize: 22, fontWeight: '700' },
  upNextExercises: { fontSize: 14 },
  upNextStart: { height: 36 },
  weightPlace: { height: 50 },
  reviewLine: { fontSize: 17 },
});
