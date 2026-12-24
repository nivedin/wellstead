import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarPicture } from '@/components/bar/bar-picture';
import { LitBody } from '@/components/body/lit-body-view';
import { Button } from '@/components/button';
import { StatusBarCover } from '@/components/gradient-header';
import { HeartRateCard } from '@/components/heart-rate-card';
import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
import { getWorkoutRecap, type WorkoutRecap } from '@/db/recap';
import { getWorkoutWork } from '@/db/recommend';
import { finishedWeek, getStreakAfter } from '@/db/streak';
import type { ExerciseWork } from '@/lib/recommend';
import type { Unit } from '@/db/types';
import { useQuery, useSettings } from '@/db/use-query';
import { getFinishSummary, type FinishExercise, type FinishSummary } from '@/db/workouts';
import { withoutEquipment } from '@/lib/labels';
import { litWork } from '@/lib/lit-work';
import { riseIn } from '@/lib/motion';
import { setChange, workChange, workText } from '@/lib/set-change';
import { formatSetWithUnit } from '@/lib/set-format';
import { barLoad, weekDone, type Streak } from '@/lib/streak';
import { toDisplayWeight } from '@/lib/units';
import { useWorkoutHeart } from '@/lib/use-workout-heart';

type Data = {
  summary: FinishSummary;
  recap: WorkoutRecap;
  work: ExerciseWork[];
  streak: Streak;
  /** It finished its week, which comes next. */
  week: boolean;
};

/** How the workout went, shown once after Finish. Next, or Android back, goes on to the week or the next workout. */
export default function WorkoutFinish() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const settings = useSettings();
  const data = useQuery(
    async (db): Promise<Data | null> => {
      const summary = await getFinishSummary(db, id);
      if (!summary) return null;
      const now = Date.now();
      return {
        summary,
        recap: await getWorkoutRecap(db, id),
        work: await getWorkoutWork(db, id),
        streak: await getStreakAfter(db, id, now),
        week: await finishedWeek(db, id, now),
      };
    },
    [id],
  );

  // One way out: Android back does what Next does.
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

const goOn = (id: string, week: boolean) =>
  router.replace({ pathname: week ? '/week-complete' : '/next-workout', params: { id } });

type DoneProps = { id: string; data: Data; settings: NonNullable<ReturnType<typeof useSettings>> };

function Done({ id, data, settings }: DoneProps) {
  const { summary, recap, work, streak, week } = data;
  const { unit } = settings;
  const trained = weekDone(streak.done, streak.target);
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const heart = useWorkoutHeart({ id, started_at: summary.started_at, ended_at: summary.ended_at }, settings);
  const lit = useMemo(() => litWork(work), [work]);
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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Share"
                hitSlop={4}
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push({ pathname: '/workout-share', params: { id } });
                }}
                style={({ pressed }) => [styles.share, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
                <Icon ios="square.and.arrow.up" android="share" size={20} weight="semibold" color={c.text} />
              </Pressable>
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

        {/* The week it finishes has the next screen to itself. */}
        {!week && (
          <Animated.View entering={enter()} style={[styles.inset, styles.week]} accessible>
            <Text style={[styles.mid, { color: c.text }]} maxFontSizeMultiplier={1.3}>
              {trained.count}
            </Text>
            <Text style={[styles.change, { color: c.accent }]}>{trained.unit} this week</Text>
            <BarPicture what={barLoad(streak)} width={204} height={184} style={styles.bar} />
          </Animated.View>
        )}

        {summary.exercises.length > 0 && (
          <Animated.View entering={enter()} style={[styles.inset, styles.section]}>
            <Heading title="Exercises" detail="Best Set" />
            {summary.exercises.map((exercise) => (
              <ExerciseRow key={exercise.id} exercise={exercise} before={recap.before[exercise.exercise_id]} unit={unit} />
            ))}
          </Animated.View>
        )}

        {trend.length > 1 && (
          <Animated.View entering={enter()} style={[styles.inset, styles.section]}>
            <Heading
              title={`Last ${trend.length} ${summary.name}`}
              detail={summary.strongest ? 'Strongest Yet' : measure === 'volume' ? `${unit} Lifted` : undefined}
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
        <Button title="Next" onPress={() => goOn(id, week)} style={styles.next} />
      </View>
    </>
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

/** An exercise's best set, and what it did against the time before. */
function ExerciseRow({
  exercise,
  before,
  unit,
}: {
  exercise: FinishExercise;
  before: WorkoutRecap['before'][string] | undefined;
  unit: Unit;
}) {
  const c = useColors();
  const shownIn = exercise.unit ?? unit;
  const change = exercise.best && setChange(exercise.best, before ?? null, exercise.kind, shownIn);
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
          <Text style={[styles.detail, { color: change.better ? c.accent : c.textSecondary }]} numberOfLines={1}>
            {change.text}
          </Text>
        )}
      </View>
      <Text style={[styles.best, { color: c.text }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
        {exercise.best ? formatSetWithUnit(exercise.best, exercise.kind, shownIn) : '–'}
      </Text>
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
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  number: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  numberText: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  share: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 44, lineHeight: 50, fontWeight: '700', letterSpacing: -1, marginTop: spacing.xs },
  figure: { marginTop: 28 },
  big: { fontSize: 56, lineHeight: 62, fontWeight: '700', letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  mid: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  what: { fontSize: 17, lineHeight: 22 },
  change: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  figures: { flexDirection: 'row', gap: 32, marginTop: 28 },
  week: { height: 120, justifyContent: 'center', marginTop: spacing.md },
  bar: { position: 'absolute', right: -24, top: -32 },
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
  best: { fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, height: PLOT, marginTop: 20 },
  column: { flex: 1, maxWidth: 64, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  ends: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  next: { minHeight: 56 },
});
