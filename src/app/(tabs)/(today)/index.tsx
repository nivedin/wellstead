import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WeekDays } from '@/components/bar/week-days';
import { ChooseWorkout } from '@/components/choose-workout';
import { StatusBarCover, useTabPagePadding } from '@/components/gradient-header';
import { Icon } from '@/components/icon';
import { StreakRow } from '@/components/streak-row';
import { useTemplateSheet } from '@/components/template-sheet';
import { TodayHero } from '@/components/today-hero';
import { TodayRow } from '@/components/today-row';
import { TodaySections } from '@/components/today-sections';
import { useWaterLog } from '@/components/water-log';
import { hideWorkoutBar } from '@/components/workout-bar';
import { useWeightLog } from '@/components/weight-log';
import { radius, spacing, useColors } from '@/constants/theme';
import { listBodyWeight } from '@/db/body-weight';
import { getReviewCard, reviewedWeek } from '@/db/review';
import { getStreak, streakTables } from '@/db/streak';
import { useQuery, useSettings } from '@/db/use-query';
import { waterByDay } from '@/db/water';
import { startWorkout } from '@/db/workouts';
import { startOfDay, weekdayName } from '@/lib/days';
import { muscleLabel } from '@/lib/labels';
import { fadeIn } from '@/lib/motion';
import { parseReminderTime } from '@/lib/reminder-times';
import { formatWaterShort, formatWeight, glassMl } from '@/lib/units';
import { startPick, useBegin } from '@/lib/use-begin';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';
import { useToday } from '@/lib/use-today';

function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function TodayTab() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  // Once a minute is enough for the greeting and to roll over at midnight.
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const focused = useIsFocused();
  const settings = useSettings();
  const { hero, pick, week, more } = useToday(now, today, !focused);
  const streak = useQuery((db) => getStreak(db, Date.now()), [today], { tables: streakTables, keep: true });
  const water = useQuery((db) => waterByDay(db, today, 1), [today], { tables: ['water'] });
  const weights = useQuery(listBodyWeight, [], { tables: ['body_weight'] });
  const reviewWeek = reviewedWeek(now, parseReminderTime(settings?.review_reminder ?? ''));
  const review = useQuery((db) => getReviewCard(db, reviewWeek), [reviewWeek], {
    tables: ['weekly_review', 'workout', 'schedule', 'template', 'template_exercise', 'template_set'],
  });
  const steps = useSteps(today, 1);
  const pagePadding = useTabPagePadding();
  const pressed = useSharedValue(0);
  const waterLog = useWaterLog(settings?.unit ?? 'kg');
  const weightLog = useWeightLog(settings?.unit ?? 'kg', weights?.[0]?.kg);
  // The status bar's cover once anything scrolls under it; the lights stop once the hero has gone.
  const [covered, setCovered] = useState(false);
  const [heroGone, setHeroGone] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [openTemplate, templateSheet] = useTemplateSheet();
  const heroBottom = useRef(Infinity);
  const begin = useBegin();

  // The card already shows the workout in progress, so the floating bar waits until it scrolls away.
  const showsWorkout = focused && hero?.state === 'progress' && !heroGone;
  useEffect(() => {
    hideWorkoutBar(showsWorkout);
    return () => hideWorkoutBar(false);
  }, [showsWorkout]);

  // The page stands as soon as there's a name and a unit; each part fills in when its own data comes.
  if (!settings) return null;

  const unit = settings.unit;
  // Whether steps are connected isn't known at first, or after a check that failed. The chip keeps its
  // place unless steps were turned off here, so nothing beside it moves when they arrive.
  const stepsToday = steps.days?.[steps.days.length - 1].value;
  const stepsChip =
    steps.access === null
      ? null
      : steps.access === 'connected' || (steps.access === undefined && settings.health_connected)
        ? {
            value: stepsToday?.toLocaleString(),
            goal: { share: (stepsToday ?? 0) / settings.step_goal, of: `of ${settings.step_goal.toLocaleString()}` },
            onPress: () => router.push('/steps'),
          }
        : { value: 'Connect', onPress: steps.connect };

  const onButton = () => {
    if (!hero) return;
    if (hero.state === 'progress') router.push('/workout');
    else if (hero.state === 'done' && hero.workoutId)
      router.push({ pathname: '/history/[id]', params: { id: hero.workoutId } });
    else begin(startPick(pick ?? null));
  };

  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: pagePadding }}
        scrollEventThrottle={16}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          setCovered(y > 0);
          setHeroGone(y > heroBottom.current);
        }}
        refreshControl={
          <RefreshControl
            refreshing={steps.refreshing}
            onRefresh={steps.refresh}
            tintColor={c.accent}
            colors={[c.accentFill]}
          />
        }>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.greeting, { color: c.text }]} numberOfLines={2}>
            {[greeting(new Date(now).getHours()), settings.name].filter(Boolean).join(', ')}
          </Text>
          <Text style={[styles.date, { color: c.textSecondary }]}>
            {new Date(today).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </Text>
        </View>

        <View onLayout={(e) => (heroBottom.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
          <TodayHero
            hero={hero}
            onButton={onButton}
            onSwap={() => setChoosing(true)}
            pressed={pressed}
            still={heroGone}
          />
        </View>

        <View style={styles.below}>
          <View style={styles.days}>
            <WeekDays today={today} week={week} opens />
          </View>

          <StreakRow streak={streak} />

          <TodayRow
            water={
              water && {
                value: formatWaterShort(water[0].ml, unit),
                goal: {
                  share: water[0].ml / settings.water_goal_ml,
                  of: `of ${formatWaterShort(settings.water_goal_ml, unit)}`,
                },
              }
            }
            onWater={() => router.push('/water')}
            onGlass={() => waterLog.log(glassMl(unit))}
            onGlassLong={waterLog.chooseAmount}
            glassActions={waterLog.otherAmounts}
            steps={stepsChip}
            weight={
              weights &&
              (weights.length > 0
                ? { value: `${formatWeight(weights[0].kg, unit)} ${unit}`, onPress: () => router.push('/weight') }
                : { value: 'Log Weight', onPress: weightLog.open })
            }
          />

          {review && (
            <Animated.View entering={fadeIn(200)}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/review')}
                style={({ pressed: down }) => [styles.review, { backgroundColor: c.surface, opacity: down ? 0.6 : 1 }]}>
                <View style={styles.reviewText}>
                  <Text style={[styles.reviewTitle, { color: c.text }]}>Weekly Review</Text>
                  <Text
                    style={[styles.reviewLine, { color: review.flagged ? c.text : c.textSecondary }]}
                    numberOfLines={1}>
                    {review.flagged
                      ? [
                          ...review.off.map((m) => muscleLabel[m]),
                          ...review.request.stalls.map((s) => review.request.exercises[s.exercise].name),
                          ...review.request.missed.map((d) => weekdayName(d, 'long')),
                        ].join(' · ')
                      : 'On Track'}
                  </Text>
                </View>
                <Icon ios="chevron.right" android="chevron_right" size={18} color={c.textSecondary} />
              </Pressable>
            </Animated.View>
          )}

          {more && more.sections.length > 0 && (
            <Animated.View key={hero?.state} entering={fadeIn(200)} style={styles.more}>
              <TodaySections more={more} onTemplate={openTemplate} onEmpty={() => begin((db) => startWorkout(db, null))} />
            </Animated.View>
          )}
        </View>
      </ScrollView>
      <StatusBarCover shown={covered} plain />
      {waterLog.amountSheet}
      {weightLog.sheet}
      <ChooseWorkout visible={choosing} onClose={() => setChoosing(false)} now={now} today={today} />
      {templateSheet}
    </>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: spacing.xs, paddingBottom: 12 },
  greeting: { fontSize: 32, lineHeight: 40, fontWeight: '700', letterSpacing: -0.32 },
  date: { fontSize: 15, lineHeight: 20, marginTop: 2 },
  days: { paddingHorizontal: 6 },
  below: { paddingHorizontal: spacing.md, paddingTop: 20, gap: 20 },
  // Sections stand further apart than the rows above them.
  more: { marginTop: spacing.xs },
  review: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  reviewText: { flex: 1, gap: 2 },
  reviewTitle: { fontSize: 17, fontWeight: '600' },
  reviewLine: { fontSize: 15 },
});
