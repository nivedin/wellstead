import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';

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
import { getSettings } from '@/db/settings';
import { getMuscleLog, getTemplateWork } from '@/db/recommend';
import { getSchedule } from '@/db/schedule';
import { lastDoneByTemplate, listTemplates } from '@/db/templates';
import { useQuery } from '@/db/use-query';
import { waterByDay } from '@/db/water';
import { countWorkouts, getActiveWorkout, startWorkout } from '@/db/workouts';
import { addDays, startOfDay } from '@/lib/days';
import { plannedTemplate } from '@/lib/next-template';
import { muscleStates, recommendNext, recoveryNote } from '@/lib/recommend';
import { stepsSource } from '@/lib/steps';
import { formatWeight, glassMl, toDisplayWater, waterUnit } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';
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
  const settings = useQuery(getSettings, []);
  const week = useQuery((db) => waterByDay(db, today), [today]);
  const workouts = useQuery((db) => countWorkouts(db, today), [today]);
  const active = useQuery(getActiveWorkout, []);
  const templates = useQuery(listTemplates, []);
  const lastDone = useQuery(lastDoneByTemplate, []);
  const weights = useQuery(listBodyWeight, []);
  const schedule = useQuery(getSchedule, []);
  const log = useQuery((db) => getMuscleLog(db, addDays(today, -28)), [today]);
  const work = useQuery(getTemplateWork, []);
  const steps = useSteps(today);
  const { scrolledPast, onLayout, onScroll } = useScrolledPast();
  const pagePadding = useTabPagePadding();
  const pressed = useSharedValue(0);
  const water = useWaterLog(settings?.unit ?? 'kg');
  const weightLog = useWeightLog(settings?.unit ?? 'kg', weights?.[0]?.kg);

  if (
    !settings ||
    !week ||
    !workouts ||
    active === undefined ||
    !templates ||
    !lastDone ||
    !weights ||
    !schedule ||
    !log ||
    !work
  ) {
    return null;
  }

  const unit = settings.unit;
  const change = weightChange(weights, 30);
  const planned = plannedTemplate(templates, schedule, lastDone, now);
  const pick = planned
    ? { template: planned.template, reason: recoveryNote(planned.template.id, work, muscleStates(log, now)) }
    : recommendNext({ templates, lastDone, log, work, goal: settings.training_goal, now });
  const next = pick?.template ?? null;

  const startNext = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await startWorkout(db, next?.id ?? null);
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
            style={styles.pill}>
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
                <Stat style={styles.stat} label="Today" value={workouts.today > 0 ? 'Done' : '–'} />
                <Stat style={styles.stat} label="This Week" value={String(workouts.week)} />
              </View>
            </Pressable>
            {!active && (
              <UpNext
                next={next}
                when={planned ? plannedDay(planned.daysAway, today) : undefined}
                reason={pick?.reason}
                onPress={startNext}
              />
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/water')}
            style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
            <CardHeading title="Water" />
            <GoalProgress
              days={week.map((d) => ({ day: d.day, value: d.ml }))}
              goal={settings.water_goal_ml}
              format={(ml) => toDisplayWater(ml, unit).toLocaleString()}
              unit={waterUnit(unit)}
            />
          </Pressable>

          {steps.access === 'connected' && steps.days && (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/steps')}
              style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
              <CardHeading title="Steps" />
              <GoalProgress days={steps.days} goal={settings.step_goal} format={(n) => n.toLocaleString()} />
            </Pressable>
          )}
          {(steps.access === 'disconnected' || steps.access === 'install') && (
            <View style={[styles.card, { backgroundColor: c.surface }]}>
              <Text style={[styles.cardTitle, { color: c.text }]}>Steps</Text>
              <Button title={`Connect ${stepsSource}`} variant="tinted" onPress={steps.connect} />
            </View>
          )}

          {weights.length > 0 ? (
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
              <Button title="Log Weight" variant="tinted" onPress={weightLog.open} />
            </View>
          )}
        </View>
      </ScrollView>
      <StatusBarCover scrolledPast={scrolledPast} />
      {water.amountSheet}
      {weightLog.sheet}
    </>
  );
}

/** "Today", "Tomorrow", or the weekday. */
function plannedDay(daysAway: number, today: number): string {
  if (daysAway === 0) return 'Today';
  if (daysAway === 1) return 'Tomorrow';
  return new Date(addDays(today, daysAway)).toLocaleDateString(undefined, { weekday: 'long' });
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
    borderRadius: 29,
    borderCurve: 'continuous',
    backgroundColor: '#FFFFFF',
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
});
