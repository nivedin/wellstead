import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarPicture, ROW_BAR } from '@/components/bar/bar-picture';
import { WeekDays } from '@/components/bar/week-days';
import { LitBody } from '@/components/body/lit-body-view';
import { Button } from '@/components/button';
import { StatusBarCover } from '@/components/gradient-header';
import { HeartRateCard } from '@/components/heart-rate-card';
import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { radius, spacing, useColors } from '@/constants/theme';
import { getWorkoutRecap, type WorkoutRecap } from '@/db/recap';
import { getWorkoutWork } from '@/db/recommend';
import { getPlannedNames } from '@/db/schedule';
import { finishedWeek, getStreakAfter, getWeekDays, type DayWorkout } from '@/db/streak';
import type { ExerciseWork } from '@/lib/recommend';
import type { Unit } from '@/db/types';
import { useQuery, useSettings } from '@/db/use-query';
import { getFinishSummary, type FinishExercise, type FinishRecord, type FinishSummary } from '@/db/workouts';
import { toToday } from '@/lib/after-workout';
import { startOfDay, startOfWeek } from '@/lib/days';
import { muscleLabel, withoutEquipment } from '@/lib/labels';
import { litWork } from '@/lib/lit-work';
import { fadeIn, riseIn } from '@/lib/motion';
import { workedMuscles } from '@/lib/muscle-progress';
import { nextLine } from '@/lib/next-template';
import { setChange, workChange, workText } from '@/lib/set-change';
import { formatSetWithUnit } from '@/lib/set-format';
import { barLoad, weekDone, type Streak } from '@/lib/streak';
import { toDisplayWeight } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { useUpNext } from '@/lib/use-up-next';
import { useWorkoutHeart } from '@/lib/use-workout-heart';

type Data = {
  summary: FinishSummary;
  recap: WorkoutRecap;
  work: ExerciseWork[];
  streak: Streak;
  /** The day it was begun, and that week's days. */
  day: number;
  days: { workouts: (DayWorkout | null)[]; planned: Set<number> };
  /** It finished its week, which has the next screen. */
  week: boolean;
};

/** How the workout went, shown once after Finish. Done, or Android back, goes on to the week it finished, or Today. */
export default function WorkoutFinish() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const settings = useSettings();
  const data = useQuery(
    async (db): Promise<Data | null> => {
      const summary = await getFinishSummary(db, id);
      if (!summary) return null;
      const now = Date.now();
      const day = startOfDay(summary.started_at);
      return {
        summary,
        recap: await getWorkoutRecap(db, id),
        work: await getWorkoutWork(db, id),
        streak: await getStreakAfter(db, id, now),
        day,
        days: {
          workouts: await getWeekDays(db, startOfWeek(day)),
          planned: new Set((await getPlannedNames(db)).keys()),
        },
        week: await finishedWeek(db, id, now),
      };
    },
    [id],
  );

  // One way out: Android back does what Done does.
  const week = data?.week ?? false;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      goOn(id, week);
      return true;
    });
    return () => sub.remove();
  }, [id, week]);

  // No finished workout to sum up, such as one deleted meanwhile: on to the Workout tab, not a blank screen.
  const gone = data === null;
  useEffect(() => {
    if (gone) router.dismissTo('/train');
  }, [gone]);

  return (
    <View style={[styles.screen, { backgroundColor: c.background }]}>
      <StatusBar style="auto" />
      {data && settings && <Done id={id} data={data} settings={settings} />}
    </View>
  );
}

function goOn(id: string, week: boolean) {
  if (week) router.replace({ pathname: '/week-complete', params: { id } });
  else toToday();
}

/** Muscles named under the workout's name. */
const NAMED = 3;

type DoneProps = { id: string; data: Data; settings: NonNullable<ReturnType<typeof useSettings>> };

function Done({ id, data, settings }: DoneProps) {
  const { summary, recap, work, streak, day, days, week } = data;
  const { unit } = settings;
  const trained = weekDone(streak.done, streak.target);
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const heart = useWorkoutHeart({ id, started_at: summary.started_at, ended_at: summary.ended_at }, settings);
  const lit = useMemo(() => litWork(work), [work]);
  const muscles = useMemo(
    () =>
      workedMuscles(work)
        .slice(0, NAMED)
        .map((w) => muscleLabel[w.muscle])
        .join(' · '),
    [work],
  );
  const [covered, setCovered] = useState(false);

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  const { measure, trend } = recap;
  const value = trend.at(-1)?.value ?? 0;
  const counted = useCountUp(measure === 'volume' ? toDisplayWeight(value, unit) : value, !still);
  const change = trend.length > 1 ? workChange(value, trend[trend.length - 2].value, measure, unit) : null;
  // Time is told below for every workout, so it's no headline.
  const headline = value > 0 && measure !== 'seconds';
  const strongest = `Your strongest ${summary.name} yet`;
  const news =
    summary.record_count > 0
      ? `${summary.record_count} new ${summary.record_count === 1 ? 'record' : 'records'}`
      : summary.strongest
        ? strongest
        : null;
  const body = { width: Math.min(width * 0.66, 300), height: 400 };

  // Each part comes up a little after the one before.
  let order = 0;
  const enter = () => riseIn(16, still).duration(320).delay(60 * order++);

  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: spacing.xl }}
        onScroll={(e) => setCovered(e.nativeEvent.contentOffset.y > 1)}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}>
        <View style={{ minHeight: body.height + 44 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Muscles Worked"
            onPress={() => {
              Haptics.selectionAsync();
              router.push({ pathname: '/workout-body', params: { id, name: summary.name } });
            }}
            style={({ pressed }) => [styles.body, { opacity: pressed ? 0.7 : 1 }]}>
            <LitBody work={lit} {...body} />
          </Pressable>

          <View style={styles.inset} pointerEvents="box-none">
            <View style={styles.top}>
              <View style={styles.number}>
                <Icon ios="checkmark" android="check" size={18} weight="bold" color={c.accent} />
                <Text style={[styles.numberText, { color: c.text }]}>Workout {summary.number.toLocaleString()}</Text>
              </View>
              <Text style={[styles.detail, { color: c.textSecondary }]}>
                {new Date(summary.started_at).toLocaleDateString(undefined, {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                })}
              </Text>
            </View>
            <View style={{ width: width * 0.52 }} pointerEvents="none">
              <Text
                accessibilityRole="header"
                style={[styles.name, { color: c.text }]}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                maxFontSizeMultiplier={1.2}>
                {summary.name}
              </Text>
              {muscles !== '' && <Text style={[styles.what, { color: c.textSecondary }]}>{muscles}</Text>}
              {headline && (
                <View style={styles.figure} accessible>
                  <Text
                    style={[styles.big, { color: c.text }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    maxFontSizeMultiplier={1.1}>
                    {Math.round(counted).toLocaleString()}
                  </Text>
                  <Text style={[styles.what, { color: c.textSecondary }]}>
                    {measure === 'volume' ? `${unit} lifted` : 'reps'}
                  </Text>
                  {change && (
                    <Text style={[styles.change, { color: change.better ? c.accent : c.textSecondary }]}>
                      {change.text}
                    </Text>
                  )}
                </View>
              )}
              <View style={styles.figures}>
                <View accessible>
                  <Text style={[styles.mid, { color: c.text }]} maxFontSizeMultiplier={1.2}>
                    {Math.max(1, Math.round(summary.seconds / 60))}
                  </Text>
                  <Text style={[styles.what, { color: c.textSecondary }]}>min</Text>
                </View>
                <View accessible>
                  <Text style={[styles.mid, { color: c.text }]} maxFontSizeMultiplier={1.2}>
                    {summary.set_count}
                  </Text>
                  <Text style={[styles.what, { color: c.textSecondary }]}>
                    {summary.set_count === 1 ? 'set' : 'sets'}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        {news && (
          <Animated.View entering={enter()} style={[styles.inset, styles.news]} accessible>
            <Text style={[styles.newsText, { color: c.text }]}>{news}</Text>
            {summary.record_count > 0 && summary.strongest && (
              <Text style={[styles.what, { color: c.textSecondary }]}>{strongest}</Text>
            )}
          </Animated.View>
        )}

        <Animated.View entering={enter()} style={[styles.inset, week ? styles.section : styles.week]}>
          {week ? (
            // Its bar has the next screen to itself.
            <Heading title="This Week" detail={`${trained.count} ${trained.unit}`} />
          ) : (
            <View style={styles.load} accessible>
              <Text style={[styles.mid, { color: c.text }]} maxFontSizeMultiplier={1.3}>
                {trained.count}
              </Text>
              <Text style={[styles.change, styles.beside, { color: c.accent }]} maxFontSizeMultiplier={1.3}>
                {trained.unit} this week
              </Text>
              <BarPicture what={barLoad(streak)} {...ROW_BAR} style={styles.bar} />
            </View>
          )}
          <View style={styles.days}>
            <WeekDays today={day} week={days} />
          </View>
        </Animated.View>

        {summary.exercises.length > 0 && (
          <Animated.View entering={enter()} style={[styles.inset, styles.section]}>
            <Heading title="Exercises" detail="Best Set" />
            {summary.exercises.map((exercise) => (
              <ExerciseRow
                key={exercise.id}
                exercise={exercise}
                before={recap.before[exercise.exercise_id]}
                record={exercise.record ? summary.records.find((r) => r.exercise_id === exercise.exercise_id) : undefined}
                unit={unit}
              />
            ))}
          </Animated.View>
        )}

        {trend.length > 1 && (
          <Animated.View entering={enter()} style={[styles.inset, styles.section]}>
            <Heading
              title={`Last ${trend.length} ${summary.name}`}
              detail={measure === 'volume' ? `${unit} Lifted` : undefined}
            />
            <Trend recap={recap} unit={unit} />
          </Animated.View>
        )}

        {heart && (
          <Animated.View entering={enter()} style={[styles.section, styles.heart]}>
            <HeartRateCard samples={heart} startedAt={summary.started_at} endedAt={summary.ended_at} />
          </Animated.View>
        )}
      </ScrollView>

      <StatusBarCover shown={covered} plain />
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md, backgroundColor: c.background }]}>
        <NextUp />
        <View style={styles.buttons}>
          <PressScale
            scale={0.96}
            onPress={() => {
              Haptics.selectionAsync();
              router.push({ pathname: '/workout-share', params: { id } });
            }}
            style={[styles.button, styles.share, { backgroundColor: c.surface }]}>
            <Icon ios="square.and.arrow.up" android="share" size={18} weight="semibold" color={c.text} />
            <Text style={[styles.shareText, { color: c.text }]}>Share</Text>
          </PressScale>
          <Button title="Done" onPress={() => goOn(id, week)} style={styles.button} />
        </View>
      </View>
    </>
  );
}

/** Tomorrow in a line. Its room is kept until it's known, and given up when there's nothing next. */
function NextUp() {
  const c = useColors();
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const pick = useUpNext(now, today);
  if (pick === null) return null;
  const name = pick?.template?.name ?? pick?.plan?.name;
  return (
    <View style={styles.next}>
      {name && (
        <Animated.Text
          entering={fadeIn(200)}
          style={[styles.detail, { color: c.textSecondary }]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.4}>
          {nextLine(name, pick?.daysAway, today)}
        </Animated.Text>
      )}
    </View>
  );
}

function Heading({ title, detail }: { title: string; detail?: string }) {
  const c = useColors();
  return (
    <View style={styles.headingRow}>
      <Text accessibilityRole="header" style={[styles.heading, { color: c.text }]} numberOfLines={1}>
        {title}
      </Text>
      {detail && <Text style={[styles.detail, { color: c.textSecondary }]}>{detail}</Text>}
    </View>
  );
}

/** An exercise's best set and sets, and what it did against the time before, or for a record, the best it beat. */
function ExerciseRow({
  exercise,
  before,
  record,
  unit,
}: {
  exercise: FinishExercise;
  before: WorkoutRecap['before'][string] | undefined;
  record: FinishRecord | undefined;
  unit: Unit;
}) {
  const c = useColors();
  const shownIn = exercise.unit ?? unit;
  const change = exercise.best && setChange(exercise.best, record?.before ?? before ?? null, exercise.kind, shownIn);
  return (
    <View style={styles.exercise} accessible>
      <View style={styles.exerciseText}>
        <View style={styles.exerciseTop}>
          <Text style={[styles.exerciseName, { color: c.text }]} numberOfLines={1}>
            {withoutEquipment(exercise.name)}
          </Text>
          {exercise.record && (
            <Icon ios="trophy.fill" android="emoji_events" filled size={15} color={c.accent} accessibilityLabel="New Best" />
          )}
        </View>
        {change && (
          <Text style={[styles.detail, { color: change.better ? c.accent : c.textSecondary }]} numberOfLines={2}>
            {change.text}
            {record && (
              <Text style={{ color: c.textSecondary }}>
                {' · was '}
                {formatSetWithUnit(record.before, record.kind, shownIn)}
              </Text>
            )}
          </Text>
        )}
      </View>
      <View style={styles.exerciseEnd}>
        <Text style={[styles.best, { color: c.text }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
          {exercise.best ? formatSetWithUnit(exercise.best, exercise.kind, shownIn) : '–'}
        </Text>
        <Text style={[styles.detail, { color: c.textSecondary }]}>
          {exercise.set_count} {exercise.set_count === 1 ? 'set' : 'sets'}
        </Text>
      </View>
    </View>
  );
}

const PLOT = 112;

/** The same workout's last times as bars, this one in the accent. */
function Trend({ recap: { trend, measure }, unit }: { recap: WorkoutRecap; unit: Unit }) {
  const c = useColors();
  const most = Math.max(...trend.map((t) => t.value));
  const said = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  const last = trend.length - 1;
  return (
    <View
      accessible
      accessibilityLabel={trend.map((t) => `${said(t.at)}, ${workText(t.value, measure, unit)}`).join('. ')}>
      <View style={styles.bars}>
        {trend.map((t, i) => (
          <View
            key={t.id}
            style={[
              styles.column,
              { height: Math.max(4, (t.value / most) * PLOT), backgroundColor: i === last ? c.accent : c.track },
            ]}
          />
        ))}
      </View>
      <View style={styles.ends}>
        <Text style={[styles.detail, { color: c.textSecondary }]}>{workText(trend[0].value, measure, unit)}</Text>
        <Text style={[styles.detail, styles.strong, { color: c.text }]}>
          {workText(trend[last].value, measure, unit)}
        </Text>
      </View>
    </View>
  );
}

const COUNT_MS = 900;

/** Counts from zero up to `target`, easing out; shows `target` straight away when not `animate`. */
function useCountUp(target: number, animate: boolean) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!animate) return;
    let frame = 0;
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / COUNT_MS);
      setValue(target * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, animate]);
  return animate ? value : target;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  inset: { paddingHorizontal: spacing.lg },
  body: { position: 'absolute', right: -44, top: 44 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  number: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  numberText: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  name: { fontSize: 44, lineHeight: 50, fontWeight: '700', letterSpacing: -1, marginTop: spacing.xs },
  figure: { marginTop: 28 },
  big: { fontSize: 56, lineHeight: 62, fontWeight: '700', letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  mid: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  what: { fontSize: 17, lineHeight: 22 },
  change: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  figures: { flexDirection: 'row', gap: 32, marginTop: 28 },
  news: { marginTop: spacing.lg },
  newsText: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.4 },
  week: { marginTop: spacing.md },
  load: { minHeight: ROW_BAR.height, justifyContent: 'center' },
  days: { marginTop: 20 },
  bar: { position: 'absolute', right: 0, top: '50%', marginTop: -ROW_BAR.height / 2 },
  /** Clear of the bar, on a second line if it must. */
  beside: { marginRight: ROW_BAR.width + spacing.sm },
  section: { marginTop: 36 },
  heart: { marginHorizontal: spacing.md },
  headingRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  heading: { flexShrink: 1, fontSize: 22, lineHeight: 28, fontWeight: '700' },
  detail: { fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '600' },
  exercise: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64 },
  exerciseText: { flex: 1 },
  exerciseTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  exerciseName: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '600' },
  exerciseEnd: { alignItems: 'flex-end' },
  best: { fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, height: PLOT, marginTop: 20 },
  column: { flex: 1, maxWidth: 64, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  ends: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  next: { minHeight: 20, alignItems: 'center', marginBottom: 12 },
  buttons: { flexDirection: 'row', gap: 12 },
  button: { flex: 1, minHeight: 56 },
  share: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: 20, borderRadius: radius.pill },
  shareText: { fontSize: 17, fontWeight: '600' },
});
