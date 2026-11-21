import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { AppState, type LayoutChangeEvent, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { HeartRateCard } from '@/components/heart-rate-card';
import { Icon } from '@/components/icon';
import { SetRows } from '@/components/set-rows';
import { Stat } from '@/components/stat';
import { headerIcon } from '@/components/tap-target';
import { hour12 } from '@/components/time-sheet';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { WorkoutMenu } from '@/components/workout-menu';
import { radius, spacing, useColors } from '@/constants/theme';
import type { Settings } from '@/db/settings';
import { useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import { getFinishSummary, getWorkoutDetail } from '@/db/workouts';
import { type ExerciseTime, exerciseTimes } from '@/lib/exercise-time';
import { CARD_GAP, hasHeartLine } from '@/lib/heart';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { muscleLabel } from '@/lib/labels';
import { fadeIn, fadeOut } from '@/lib/motion';
import { muscleSplit } from '@/lib/muscle-split';
import { formatReminderTime, formatTimeSpan } from '@/lib/reminder-times';
import { useSheetParams } from '@/lib/sheet-route';
import { supersetLabels } from '@/lib/set-format';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';
import { askHeartAccess, fromHealth, readWorkoutHeart } from '@/lib/workout-heart';

/** Muscles shown before "Show more". */
const SPLIT_SHOWN = 3;

export default function WorkoutDetailScreen() {
  const c = useColors();
  const barPadding = useWorkoutBarPadding();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Opened over the workout on iOS, by way of an exercise's page: what it opens comes up over it too.
  const sheet = useSheetParams();
  const workout = useQuery((db) => getWorkoutDetail(db, id), [id]);
  const summary = useQuery((db) => getFinishSummary(db, id), [id]);
  const settings = useSettings();
  const active = useActiveWorkout();
  const [allMuscles, setAllMuscles] = useState(false);
  const heart = useWorkoutHeart(workout ?? undefined, settings);

  // Deleted, here or from its menu, or not finished: there's nothing to show, so back to the list.
  const gone = workout === null || summary === null;
  useEffect(() => {
    if (gone && router.canGoBack()) router.back();
  }, [gone]);

  if (!workout || !summary || !settings) return null;

  const unit = settings.unit;
  const labels = supersetLabels(workout.exercises);
  const records = new Set(summary.record_set_ids);
  const split = muscleSplit(workout.exercises);
  const hiddenMuscles = split.length - SPLIT_SHOWN;
  const started = new Date(workout.started_at);
  // Unbroken, so a date line too long to fit moves the times down whole rather than splitting them:
  // no-break spaces, and a word joiner after the dash, which a line could otherwise break after.
  const when =
    workout.ended_at == null
      ? formatReminderTime({ hour: started.getHours(), minute: started.getMinutes() }, hour12).replace(' ', '\u00A0')
      : formatTimeSpan(workout.started_at, workout.ended_at, hour12)
          .join('\u00A0–\u2060\u00A0')
          .replace(/ /g, '\u00A0');
  const times = exerciseTimes(workout);
  const ended = workout.ended_at ?? Math.max(workout.started_at, ...[...times.values()].map((time) => time.end));
  // Every card's times take the room of the widest, so each track starts in line with the others.
  const widest = [...times.values()]
    .map((time) => formatTimeSpan(time.start, time.end, hour12, true).join(' – ').replace(/\d/g, '0'))
    .reduce((wide, label) => (label.length > wide.length ? label : wide), '00:00 – 00:00');

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + barPadding }]}>
      <Stack.Screen
        options={{
          title: '',
          headerLargeTitleEnabled: false,
          headerRight: () => (
            <WorkoutMenu workoutId={workout.id} canCopy={active === null}>
              <View style={headerIcon}>
                <Icon ios="ellipsis.circle" android="more_vert" color={c.accent} />
              </View>
            </WorkoutMenu>
          ),
        }}
      />

      <View style={styles.top}>
        <Text style={[styles.date, { color: c.textSecondary }]}>
          {started.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}{' '}
          · {when}
        </Text>
        <Text style={[styles.name, { color: c.text }]}>{workout.name}</Text>
        {workout.notes !== '' && <Text style={[styles.notes, { color: c.text }]}>{workout.notes}</Text>}
      </View>

      <View style={styles.stats}>
        <Stat style={styles.stat} label="Time" value={formatHoursMinutes(summary.seconds)} />
        {summary.volume_kg > 0 && (
          <Stat
            style={styles.stat}
            label="Volume"
            value={`${Math.round(toDisplayWeight(summary.volume_kg, unit)).toLocaleString()} ${unit}`}
          />
        )}
        <Stat style={styles.stat} label="Sets" value={String(summary.set_count)} />
        {summary.record_count > 0 && (
          <Stat style={styles.stat} label="Records" value={String(summary.record_count)} trophy />
        )}
      </View>

      {heart && workout.ended_at != null && (
        // Read after the rest, and on iPhone again as an Apple Watch's readings arrive: it fades in.
        <Animated.View
          entering={fadeIn(200)}
          exiting={fadeOut(200)}
          style={[styles.section, styles.rule, { borderTopColor: c.separator }]}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>Heart Rate</Text>
          <HeartRateCard samples={heart} startedAt={workout.started_at} endedAt={workout.ended_at} />
        </Animated.View>
      )}

      {split.length > 0 && (
        <View style={[styles.section, !heart && styles.rule, { borderTopColor: c.separator }]}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>Muscle Split</Text>
          {(allMuscles ? split : split.slice(0, SPLIT_SHOWN)).map(({ muscle, share }) => (
            <View key={muscle} style={styles.muscle}>
              <Text style={[styles.muscleName, { color: c.text }]}>{muscleLabel[muscle]}</Text>
              <View style={styles.barRow}>
                {/* Scaled so a muscle with every set still leaves room for its label. */}
                <View style={[styles.bar, { width: `${share * 80}%`, backgroundColor: c.accent }]} />
                <Text style={[styles.share, { color: c.textSecondary }]}>{Math.round(share * 100)}%</Text>
              </View>
            </View>
          ))}
          {hiddenMuscles > 0 && (
            <Pressable hitSlop={8} onPress={() => setAllMuscles(!allMuscles)} style={styles.toggle}>
              <Text style={[styles.toggleText, { color: c.accent }]}>
                {allMuscles ? 'Show less' : `Show ${hiddenMuscles} more`}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>Exercises</Text>
        {workout.exercises.map((entry) => {
          const time = times.get(entry.id);
          return (
            <View key={entry.id} style={[styles.card, { backgroundColor: c.surface }]}>
              <Pressable
                onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: entry.exercise_id, ...sheet } })}
                style={({ pressed }) => [styles.exerciseHeader, { opacity: pressed ? 0.6 : 1 }]}>
                <View style={styles.exerciseTitle}>
                  {labels.get(entry.id) && (
                    <Text style={[styles.badge, { color: c.accent, backgroundColor: c.accentTint }]}>
                      {labels.get(entry.id)}
                    </Text>
                  )}
                  <Text style={[styles.exercise, { color: c.accent }]} numberOfLines={2}>
                    {entry.exercise.name}
                  </Text>
                  {time && (
                    // A share under a minute still reads as one, never as nothing at all.
                    <Text style={[styles.time, { color: c.textSecondary }]}>
                      {formatHoursMinutes(Math.max(time.seconds, 60))}
                    </Text>
                  )}
                  <Icon ios="chevron.right" android="chevron_right" size={18} color={c.textSecondary} />
                </View>
                {time && <Timeline time={time} started={workout.started_at} ended={ended} widest={widest} />}
              </Pressable>
              {entry.notes !== '' && <Text style={[styles.notes, { color: c.textSecondary }]}>{entry.notes}</Text>}

              <SetRows
                sets={entry.sets}
                kind={entry.exercise.kind}
                unit={entry.exercise.unit ?? unit}
                stripe={c.inset}
                isRecord={(set) => records.has(set.id)}
              />
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

/**
 * A finished workout's heart rate within its times, when there's a line to draw: two readings in a
 * row close enough to join. Apple Health's arrive late from an Apple Watch and change nothing here,
 * so it's read again each time the screen or the app comes back. The first time, it asks to read.
 * With Apple Health disconnected in Settings it's neither asked nor read.
 */
function useWorkoutHeart(
  workout: { id: string; started_at: number; ended_at: number | null } | undefined,
  settings: Settings | undefined,
) {
  const [reads, readAgain] = useReducer((n: number) => n + 1, 0);
  const finished = workout?.ended_at != null;
  // Until the settings are read, whether it may be isn't known.
  const allowed = settings !== undefined && (!fromHealth || settings.health_connected);
  useFocusEffect(
    useCallback(() => {
      if (!finished || !allowed) return;
      askHeartAccess().then((asked) => asked && readAgain());
      readAgain();
      const change = AppState.addEventListener('change', (state) => state === 'active' && readAgain());
      return () => change.remove();
    }, [finished, allowed]),
  );
  const samples = useQuery(
    async (db) => (allowed && workout?.ended_at != null ? readWorkoutHeart(db, workout) : null),
    [workout?.id, workout?.started_at, workout?.ended_at, allowed, reads],
    { tables: ['workout_heart'], keep: true },
  );
  return allowed && samples && hasHeartLine(samples, CARD_GAP) ? samples : null;
}

/** When an exercise ran, then the whole workout as a hairline with the exercise's stretch of it in the accent. */
function Timeline({
  time,
  started,
  ended,
  widest,
}: {
  time: ExerciseTime;
  started: number;
  ended: number;
  widest: string;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const [from, to] = formatTimeSpan(time.start, time.end, hour12, true);
  const spoken = formatTimeSpan(time.start, time.end, hour12);
  const length = Math.max(ended - started, 1);
  // Placed in points, so a stretch too short to see keeps its 3pt and still ends inside the track.
  const dash = Math.max(3, ((time.end - time.start) / length) * width);
  const left = Math.max(0, Math.min(((time.start - started) / length) * width, width - dash));
  return (
    <View style={styles.timeline}>
      {/* Read as part of the header, not a stop of its own; kept unflattened so it holds the label. */}
      <View accessibilityLabel={`From ${spoken[0]} to ${spoken[1]}`} collapsable={false}>
        <Text
          style={[styles.span, styles.sizer]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          accessibilityElementsHidden
          importantForAccessibility="no">
          {widest}
        </Text>
        <Text
          style={[styles.span, StyleSheet.absoluteFill, { color: c.textSecondary }]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_TEXT_SCALE}>
          {from} – {to}
        </Text>
      </View>
      <View
        style={styles.track}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <View style={[styles.trackLine, { backgroundColor: c.track }]} />
        {width > 0 && <View style={[styles.dash, { left, width: dash, backgroundColor: c.accent }]} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  top: { gap: spacing.xs },
  date: { fontSize: 15 },
  name: { fontSize: 28, fontWeight: '700', letterSpacing: -0.3 },
  notes: { fontSize: 15 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
  stat: { width: '33%' },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.lg },
  section: { gap: spacing.md },
  sectionTitle: { fontSize: 20, fontWeight: '700' },
  muscle: { gap: spacing.xs },
  muscleName: { fontSize: 16 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: { height: 12, borderRadius: 6 },
  share: { fontSize: 15, fontVariant: ['tabular-nums'] },
  toggle: { alignSelf: 'flex-start' },
  toggleText: { fontSize: 16, fontWeight: '600' },
  card: { borderRadius: radius.group, borderCurve: 'continuous', padding: spacing.md, gap: spacing.xs },
  exerciseHeader: { gap: 2, marginBottom: spacing.xs },
  exerciseTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: { fontSize: 13, fontWeight: '700', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 6 },
  exercise: { flex: 1, fontSize: 17, fontWeight: '600' },
  time: { fontSize: 15, fontVariant: ['tabular-nums'] },
  timeline: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  span: { fontSize: 13, fontVariant: ['tabular-nums'] },
  sizer: { opacity: 0 },
  track: { flex: 1, height: 12, justifyContent: 'center' },
  trackLine: { height: 1, borderRadius: 0.5 },
  dash: { position: 'absolute', top: 4.5, height: 3, borderRadius: 1.5 },
});
