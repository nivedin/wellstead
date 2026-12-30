import * as Haptics from 'expo-haptics';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedReaction, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { WeekDays } from '@/components/bar/week-days';
import { ChooseWorkout } from '@/components/choose-workout';
import { Away, GlidePage, glideTo } from '@/components/glide/glide';
import { useToWorkout } from '@/components/glide/to-workout';
import { Icon } from '@/components/icon';
import { done, landed, useArriving, useWanted } from '@/components/onboarding/arrival';
import { usePaper } from '@/components/one/paper';
import { useCameTo } from '@/components/past/came-to';
import { StreakRow } from '@/components/streak-row';
import { StatusBarCover, useTabPagePadding } from '@/components/tab-page';
import { EDGE, Row, useLines, words } from '@/components/tabs/parts';
import { TodayHero } from '@/components/tabs/today-hero';
import { TodayLists } from '@/components/tabs/today-lists';
import { TodayMeasures } from '@/components/tabs/today-measures';
import { useTemplateSheet } from '@/components/template-sheet';
import { useWaterLog } from '@/components/water-log';
import { useWorkoutShown } from '@/components/workout-bar';
import { useColors } from '@/constants/theme';
import { listBodyWeight } from '@/db/body-weight';
import { lastProtein, logProtein, proteinOn } from '@/db/protein';
import { getReviewCard, reviewedWeek } from '@/db/review';
import { getStreak, streakTables } from '@/db/streak';
import { useDb } from '@/db/use-db';
import { useQuery, useSettings } from '@/db/use-query';
import { waterByDay } from '@/db/water';
import { startWorkout } from '@/db/workouts';
import { recentDay, startOfDay, weekdayName } from '@/lib/days';
import { muscleLabel } from '@/lib/labels';
import { fadeIn } from '@/lib/motion';
import { ofClient } from '@/lib/of-client';
import { openWorkout } from '@/lib/open-workout';
import { PROTEIN_ENTRY } from '@/lib/protein';
import { parseReminderTime } from '@/lib/reminder-times';
import { BUTTON, fitToday } from '@/lib/tabs/fit';
import { greetingFor, helloAt } from '@/lib/today';
import { formatWaterShort, formatWeight, glassMl } from '@/lib/units';
import { startPick, useBegin } from '@/lib/use-begin';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';
import { useToday } from '@/lib/use-today';
import { formatWeightChange, weightChange } from '@/lib/weight-change';
import { useTabRoom, useWindowInsets } from '@/lib/window-insets';

/** A figure and its unit: "1.25 L". */
function parted(text: string): { value: string; unit: string } {
  const at = text.indexOf(' ');
  return { value: text.slice(0, at), unit: text.slice(at + 1) };
}

/** Days a change of weight is over, as on its own page. */
const DAYS = 30;

export default function TodayTab() {
  const db = useDb();
  const c = useColors();
  const paper = usePaper();
  const insets = useWindowInsets();
  const { width } = useWindowDimensions();
  const lines = useLines();
  // Once a minute is enough for the greeting and to roll over at midnight.
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const focused = useIsFocused();
  const settings = useSettings();
  const { hero, pick, week, more } = useToday(now, today, !focused);
  const streak = useQuery((db) => getStreak(db, Date.now()), [today], { tables: streakTables, keep: true });
  const protein = useQuery((db) => proteinOn(db, today), [today], { tables: ['protein'] });
  const water = useQuery((db) => waterByDay(db, today, 1), [today], { tables: ['water'] });
  const weights = useQuery(listBodyWeight, [], { tables: ['body_weight'] });
  const reviewWeek = reviewedWeek(now, parseReminderTime(settings?.review_reminder ?? ''));
  const review = useQuery((db) => getReviewCard(db, reviewWeek), [reviewWeek], {
    tables: ['weekly_review', 'workout', 'schedule', 'template', 'template_exercise', 'template_set'],
  });
  const steps = useSteps(today, 1);
  const pagePadding = useTabPagePadding();
  const waterLog = useWaterLog(settings?.unit ?? 'kg');
  const [choosing, setChoosing] = useState(false);
  const [openTemplate, templateSheet] = useTemplateSheet(hero && 'name' in hero ? hero.name : undefined);
  const begin = useBegin();
  const toWorkout = useToWorkout();
  const cameTo = useCameTo();
  // Straight from onboarding, whose last page is this one's first screen, over it.
  const arriving = useArriving();
  const [arrived] = useState(arriving);
  useEffect(() => {
    if (arrived && hero) landed.set(true);
  }, [arrived, hero]);

  const { room, onLayout } = useTabRoom();
  const fit = fitToday(width, room, insets.top);

  const scrolled = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => scrolled.set(e.contentOffset.y));
  // The status bar's cover once anything scrolls under it; the clock stops once the first screen and its button have gone.
  const [offset, setOffset] = useState<0 | 1 | 2>(0);
  const gone = fit.buttons + BUTTON - insets.top;
  useAnimatedReaction(
    () => (scrolled.get() > gone ? 2 : scrolled.get() > 4 ? 1 : 0),
    (is, was) => {
      if (is !== was) scheduleOnRN(setOffset, is);
    },
  );

  // The first screen already shows the workout in progress, so the floating bar waits until it scrolls away.
  const inView = focused && offset < 2;
  useWorkoutShown(inView && hero?.state === 'progress');

  const onButton = () => {
    if (!hero) return;
    if (hero.state === 'progress') openWorkout(db, toWorkout.resumes(hero));
    else if (hero.state === 'done')
      glideTo(
        { pathname: '/history/[id]', params: { id: hero.workoutId, ...ofClient(db) } },
        cameTo(hero.name, { figure: hero.total.figures, unit: hero.total.word }, hero.worked),
      );
    else begin(startPick(pick ?? null), 'name' in hero ? toWorkout.starts(hero.name) : pick ? toWorkout.unnamed() : toWorkout.empties());
  };

  // What was tapped there before this was up to it.
  const wanted = useWanted();
  const opens = useEffectEvent(() => {
    if (wanted === 'choose') return;
    if (wanted === 'start') onButton();
    else if (wanted) router.push({ pathname: '/import', params: { name: wanted.imports } });
    done();
  });
  const due = wanted !== null && hero !== undefined;
  useEffect(() => {
    if (due) opens();
  }, [due]);

  // The page stands as soon as there's a name and a unit; each part fills in when its own data comes.
  if (!settings) return null;

  const unit = settings.unit;
  const [latest] = weights ?? [];
  const change = weights && weightChange(weights, DAYS);
  // Whether steps are connected isn't known at first, or after a check that failed. They keep their
  // place unless steps were turned off here, so nothing beside them moves when they arrive.
  const stepsToday = steps.days?.[steps.days.length - 1].value;
  const flagged =
    review &&
    (review.flagged
      ? [
          ...review.off.map((m) => muscleLabel[m]),
          ...review.request.stalls.map((s) => review.request.exercises[s.exercise].name),
          ...review.request.missed.map((d) => weekdayName(d, 'long')),
        ].join(' · ')
      : 'On Track');
  const stepsConnected = steps.access === 'connected' || (steps.access === undefined && settings.health_connected);

  return (
    <GlidePage name="today" late ready={hero !== undefined} style={[styles.page, { backgroundColor: paper.page }]} onLayout={onLayout}>
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: pagePadding }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        refreshControl={
          <RefreshControl
            refreshing={steps.refreshing}
            onRefresh={steps.refresh}
            progressViewOffset={insets.top}
            tintColor={paper.ink}
            colors={[c.accentFill]}
          />
        }>
        <TodayHero
          greeting={greetingFor(hero?.state === 'back' ? 'Welcome back' : helloAt(new Date(now).getHours()), settings.name)}
          today={today}
          hero={hero}
          fit={fit}
          top={insets.top}
          scrolled={scrolled}
          inView={inView}
          there={arrived}
          onButton={onButton}
          onSwap={() => setChoosing(true)}
        />

        <Away by={34}>
          <View style={styles.week}>
            <WeekDays today={today} week={week} opens />
          </View>

          <View style={styles.streak}>
            <StreakRow streak={streak} />
          </View>

          <TodayMeasures
            protein={{ grams: protein, goal: settings.protein_goal, onPress: () => router.push('/protein') }}
            onProtein={async () => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              await logProtein(db, (await lastProtein(db)) ?? PROTEIN_ENTRY.usual);
            }}
            water={{
              ...(water ? parted(formatWaterShort(water[0].ml, unit)) : { value: undefined }),
              detail: `of ${formatWaterShort(settings.water_goal_ml, unit)} water`,
              share: water ? water[0].ml / settings.water_goal_ml : 0,
              onPress: () => router.push('/water'),
            }}
            onGlass={() => waterLog.log(glassMl(unit))}
            onGlassLong={waterLog.chooseAmount}
            glassActions={waterLog.otherAmounts}
            steps={
              steps.access === null
                ? null
                : stepsConnected
                  ? {
                      value: stepsToday?.toLocaleString(),
                      detail: `of ${settings.step_goal.toLocaleString()} steps`,
                      share: (stepsToday ?? 0) / settings.step_goal,
                      onPress: () => router.push('/steps'),
                    }
                  : { value: 'Connect', detail: 'Steps', asks: true, onPress: steps.connect }
            }
            weight={
              !weights
                ? { value: undefined, detail: '' }
                : latest
                  ? {
                      value: formatWeight(latest.kg, unit),
                      unit,
                      detail: `Weight, ${change != null && change !== 0 ? formatWeightChange(change, unit) : recentDay(latest.logged_at, today).toLowerCase()}`,
                      onPress: () => router.push('/weight'),
                    }
                  : { value: 'Log Weight', detail: 'Weight', asks: true, onPress: () => router.push('/weight') }
            }
          />

          {review && (
            <Animated.View entering={fadeIn(200)} style={styles.review}>
              <Row label={`Weekly Review, ${flagged}`} onPress={() => router.push('/review')} style={styles.reviewRow}>
                <View style={styles.reviewText}>
                  <Text style={[words.text, words.strong, { color: paper.ink }]}>Weekly Review</Text>
                  <Text numberOfLines={lines} style={[words.text, { color: paper.dim }]}>
                    {flagged}
                  </Text>
                </View>
                <Icon ios="chevron.right" android="chevron_right" size={16} weight="semibold" color={paper.faint} />
              </Row>
            </Animated.View>
          )}

          {more && more.sections.length > 0 && (
            <Animated.View key={hero?.state} entering={fadeIn(200)}>
              <TodayLists more={more} today={today} onTemplate={openTemplate} onEmpty={() => begin((db) => startWorkout(db, null), toWorkout.empties())} />
            </Animated.View>
          )}
        </Away>
      </Animated.ScrollView>
      <StatusBarCover shown={offset > 0} />
      {waterLog.amountSheet}
      <ChooseWorkout
        visible={choosing || (due && wanted === 'choose')}
        onClose={() => {
          setChoosing(false);
          if (wanted === 'choose') done();
        }}
        now={now}
        today={today}
      />
      {templateSheet}
    </GlidePage>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  week: { marginTop: 14, paddingHorizontal: EDGE - 3 },
  streak: { marginTop: 30, paddingHorizontal: EDGE },
  review: { marginTop: 30, paddingHorizontal: EDGE },
  reviewRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  reviewText: { flex: 1 },
});
