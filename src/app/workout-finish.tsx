import { makeImageFromView } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Sharing from 'expo-sharing';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { BackHandler, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { FinishCard, MARK_OPEN } from '@/components/finish-card';
import { HeartRateCard } from '@/components/heart-rate-card';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { radius, spacing, useColors } from '@/constants/theme';
import { getWorkoutWork } from '@/db/recommend';
import type { Unit } from '@/db/types';
import { useQuery, useSettings } from '@/db/use-query';
import { getFinishSummary, getTrainingDays, getWorkoutDetail, type FinishExercise, type FinishRecord, type FinishSummary } from '@/db/workouts';
import { addDays, startOfDay, startOfWeek } from '@/lib/days';
import { riseIn } from '@/lib/motion';
import { workedMuscles, type WorkedMuscle } from '@/lib/muscle-progress';
import { formatSetWithUnit } from '@/lib/set-format';
import { toDisplayWeight } from '@/lib/units';
import { useWorkoutHeart } from '@/lib/use-workout-heart';
import { workoutText } from '@/lib/workout-text';

/** Lands on the workout in History, with the list underneath to go back to. */
function leave(id: string) {
  router.replace({ pathname: '/train/history/[id]', params: { id } }, { withAnchor: true });
}

/** Shown once after Finish. Done, or Android back, lands on the workout in History. */
export default function WorkoutFinish() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const summary = useQuery((db) => getFinishSummary(db, id), [id]);
  const settings = useSettings();
  const work = useQuery((db) => getWorkoutWork(db, id), [id]);
  const worked = useMemo(() => workedMuscles(work ?? []), [work]);

  // One way out: Android back does what Done does.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leave(id);
      return true;
    });
    return () => sub.remove();
  }, [id]);

  // No finished workout to sum up, such as one deleted meanwhile: on to the Workout tab, not a blank screen.
  const gone = summary === null;
  useEffect(() => {
    if (gone) router.dismissTo('/train');
  }, [gone]);

  return (
    <View style={[styles.screen, { backgroundColor: c.background }]}>
      <StatusBar style="auto" />
      {summary && settings && work && (
        <Summary id={id} summary={summary} worked={worked} unit={settings.unit} settings={settings} />
      )}
    </View>
  );
}

type SummaryProps = {
  id: string;
  summary: FinishSummary;
  worked: WorkedMuscle[];
  unit: Unit;
  settings: NonNullable<ReturnType<typeof useSettings>>;
};

function Summary({ id, summary, worked, unit, settings }: SummaryProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const card = useRef<ComponentRef<typeof View>>(null);
  const drawn = useSharedValue(reduceMotion ? 1 : MARK_OPEN);
  const db = useSQLiteContext();
  const [sharing, setSharing] = useState(false);
  const heart = useWorkoutHeart(
    { id, started_at: summary.started_at, ended_at: summary.ended_at },
    settings,
  );
  const weekStart = startOfWeek(startOfDay(summary.started_at));
  const days = useQuery((db) => getTrainingDays(db, weekStart), [weekStart]);

  // The mark closes, and the buzz says it's done.
  useEffect(() => {
    const success = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (reduceMotion) {
      success();
      return;
    }
    drawn.set(
      withDelay(
        350,
        withTiming(1, { duration: 600, easing: Easing.inOut(Easing.cubic) }, (finished) => {
          if (finished) scheduleOnRN(success);
        }),
      ),
    );
  }, [drawn, reduceMotion]);

  const seconds = useCountUp(summary.seconds, !reduceMotion);
  const volume = useCountUp(toDisplayWeight(summary.volume_kg, unit), !reduceMotion);
  const sets = useCountUp(summary.set_count, !reduceMotion);

  const shareText = async () => {
    const workout = await getWorkoutDetail(db, id);
    if (workout) Share.share({ message: workoutText(workout, unit) });
  };

  const share = async () => {
    if (sharing) return;
    Haptics.selectionAsync();
    setSharing(true);
    try {
      // Once the card has drawn without its control.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      // Skia's types still take a class component's ref; a view's works the same.
      const image = await makeImageFromView(card as unknown as RefObject<null>);
      if (!image) return;
      const file = new File(Paths.cache, `wellstead-workout-${summary.number}.png`);
      file.create({ overwrite: true });
      await file.write(image.encodeToBytes());
      await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
    } catch {
      // Closed, or not shared: nothing to say.
    } finally {
      setSharing(false);
    }
  };

  const headline =
    summary.record_count > 0
      ? `${summary.record_count} new ${summary.record_count === 1 ? 'record' : 'records'}`
      : summary.strongest
        ? `Your strongest ${summary.name} yet`
        : null;
  // Each part after the card comes up a little after the one before.
  let order = 0;
  const enter = () => riseIn(16, reduceMotion).duration(320).delay(250 + 70 * order++);

  return (
    <>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.sm }]}
        showsVerticalScrollIndicator={false}>
        <Animated.View entering={riseIn(24, reduceMotion).duration(400)}>
          <FinishCard
            cardRef={card}
            name={summary.name}
            number={summary.number}
            startedAt={summary.started_at}
            seconds={seconds}
            volume={summary.volume_kg > 0 ? volume : 0}
            sets={sets}
            unit={unit}
            worked={worked}
            drawn={drawn}
            picture={sharing}
            onBody={() => {
              Haptics.selectionAsync();
              router.push({ pathname: '/workout-body', params: { id, name: summary.name } });
            }}
          />
        </Animated.View>

        {headline && (
          <Animated.View entering={enter()} style={styles.headline}>
            <Text style={[styles.headlineText, { color: c.text }]}>{headline}</Text>
            {summary.record_count > 0 && summary.strongest && (
              <Text style={[styles.subline, { color: c.textSecondary }]}>Your strongest {summary.name} yet.</Text>
            )}
          </Animated.View>
        )}
        {summary.records.map((record) => (
          <Animated.View key={record.set_id} entering={enter()}>
            <RecordCard record={record} unit={unit} />
          </Animated.View>
        ))}

        {heart && (
          <Animated.View entering={enter()}>
            <HeartRateCard samples={heart} startedAt={summary.started_at} endedAt={summary.ended_at} />
          </Animated.View>
        )}

        {days && (
          <Animated.View entering={enter()}>
            <WeekCard weekStart={weekStart} days={days} today={startOfDay(summary.started_at)} />
          </Animated.View>
        )}

        {summary.exercises.length > 0 && (
          <Animated.View entering={enter()}>
            <ExercisesCard exercises={summary.exercises} unit={unit} />
          </Animated.View>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md, backgroundColor: c.background }]}>
        <View style={styles.half}>
          <Menu
            fill
            actions={[
              { title: 'Share Image', icon: { ios: 'photo', android: 'image' }, onPress: share },
              { title: 'Share Text', icon: { ios: 'text.alignleft', android: 'notes' }, onPress: shareText },
            ]}>
            <View style={[styles.button, { backgroundColor: c.surface, opacity: sharing ? 0.7 : 1 }]}>
              <Icon ios="square.and.arrow.up" android="share" size={18} color={c.text} weight="semibold" />
              <Text style={[styles.buttonText, { color: c.text }]}>Share</Text>
            </View>
          </Menu>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => leave(id)}
          style={({ pressed }) => [styles.button, { backgroundColor: c.accentFill, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[styles.buttonText, styles.done]}>Done</Text>
        </Pressable>
      </View>
    </>
  );
}

/** A set that beat every earlier one of its exercise, and the best it beat. */
function RecordCard({ record, unit }: { record: FinishRecord; unit: Unit }) {
  const c = useColors();
  const shownIn = record.unit ?? unit;
  return (
    <View style={[styles.card, styles.record, { backgroundColor: c.surface }]}>
      <View style={[styles.trophy, { backgroundColor: c.accentTint }]}>
        <Icon ios="trophy.fill" android="emoji_events" size={18} color={c.onTint} />
      </View>
      <View style={styles.recordText}>
        <Text style={[styles.recordName, { color: c.text }]} numberOfLines={1}>
          {record.name}
        </Text>
        <Text style={[styles.recordBefore, { color: c.textSecondary }]} numberOfLines={1}>
          Was {formatSetWithUnit(record.before, record.kind, shownIn)}
        </Text>
      </View>
      <Text style={[styles.recordSet, { color: c.accent }]} numberOfLines={1}>
        {formatSetWithUnit(record.set, record.kind, shownIn)}
      </Text>
    </View>
  );
}

/** The week of the workout, Monday first: the days trained, and the workout's own. */
function WeekCard({ weekStart, days, today }: { weekStart: number; days: number[]; today: number }) {
  const c = useColors();
  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <View style={styles.cardTitleRow}>
        <Text style={[styles.cardTitle, { color: c.text }]}>This Week</Text>
        <Text style={[styles.cardDetail, { color: c.textSecondary }]}>
          {days.length} {days.length === 1 ? 'workout' : 'workouts'}
        </Text>
      </View>
      <View style={styles.week}>
        {Array.from({ length: 7 }, (_, day) => {
          const start = addDays(weekStart, day);
          const trained = days.includes(day);
          const label = new Date(start).toLocaleDateString(undefined, { weekday: 'narrow' });
          const spoken = new Date(start).toLocaleDateString(undefined, { weekday: 'long' });
          return (
            <View
              key={day}
              style={styles.day}
              accessible
              accessibilityLabel={`${spoken}, ${trained ? 'trained' : 'rest'}`}>
              <View style={start === today && [styles.today, { borderColor: c.accent }]}>
                <View
                  style={[
                    styles.dot,
                    trained ? { backgroundColor: c.accentFill } : [styles.rest, { borderColor: c.separator }],
                  ]}>
                  {trained && <Icon ios="checkmark" android="check" size={13} color="#FFFFFF" weight="bold" />}
                </View>
              </View>
              <Text style={[styles.dayLabel, { color: c.textSecondary }]}>{label}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Each exercise with its best set, its sets against the most any exercise had, and a record. */
function ExercisesCard({ exercises, unit }: { exercises: FinishExercise[]; unit: Unit }) {
  const c = useColors();
  const most = Math.max(...exercises.map((e) => e.set_count));
  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <Text style={[styles.cardTitle, { color: c.text }]}>Exercises</Text>
      {exercises.map((exercise, i) => (
        <View
          key={exercise.id}
          style={[
            styles.exercise,
            i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
          ]}>
          <View style={styles.exerciseTop}>
            <Text style={[styles.exerciseName, { color: c.text }]} numberOfLines={1}>
              {exercise.name}
            </Text>
            {exercise.record && (
              <Text style={[styles.pr, { color: c.onTint, backgroundColor: c.accentTint }]}>PR</Text>
            )}
            <Text style={[styles.cardDetail, { color: c.textSecondary }]}>
              {exercise.set_count} {exercise.set_count === 1 ? 'set' : 'sets'}
            </Text>
          </View>
          <View style={styles.exerciseBottom}>
            <View style={[styles.track, { backgroundColor: c.inset }]}>
              <View
                style={[styles.fill, { width: `${(exercise.set_count / most) * 100}%`, backgroundColor: c.accent }]}
              />
            </View>
            <Text style={[styles.best, { color: c.text }]} numberOfLines={1}>
              {exercise.best ? formatSetWithUnit(exercise.best, exercise.kind, exercise.unit ?? unit) : '–'}
            </Text>
          </View>
        </View>
      ))}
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

const DOT = 30;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: 12 },
  headline: { paddingHorizontal: spacing.xs, paddingTop: spacing.sm, gap: 2 },
  headlineText: { fontSize: 28, fontWeight: '800', letterSpacing: -0.4 },
  subline: { fontSize: 15 },
  card: { borderRadius: 18, borderCurve: 'continuous', padding: spacing.md, gap: 12 },
  record: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  trophy: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  recordText: { flex: 1, gap: 2 },
  recordName: { fontSize: 16, fontWeight: '700' },
  recordBefore: { fontSize: 13, fontVariant: ['tabular-nums'] },
  recordSet: { fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  cardTitleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  cardDetail: { fontSize: 14, fontVariant: ['tabular-nums'] },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 6 },
  today: { borderWidth: 2, borderRadius: radius.pill, padding: 2, margin: -4 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, alignItems: 'center', justifyContent: 'center' },
  rest: { borderWidth: 2, borderStyle: 'dashed' },
  dayLabel: { fontSize: 12 },
  exercise: { gap: 8, paddingTop: 12 },
  exerciseTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  exerciseName: { flex: 1, fontSize: 16, fontWeight: '600' },
  pr: { fontSize: 12, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 9, overflow: 'hidden' },
  exerciseBottom: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  best: { minWidth: 96, textAlign: 'right', fontSize: 14, fontVariant: ['tabular-nums'] },
  footer: { flexDirection: 'row', gap: 12, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  half: { flex: 1 },
  button: {
    flex: 1,
    height: 54,
    borderRadius: 27,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 17, fontWeight: '700' },
  done: { color: '#FFFFFF' },
});
