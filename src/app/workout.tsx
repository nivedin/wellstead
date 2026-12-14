import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated';

import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { EmptyWorkout } from '@/components/empty-workout';
import { Icon } from '@/components/icon';
import { KeypadArea, KeypadScrollView } from '@/components/keypad';
import { ReorderArea } from '@/components/reorder';
import { REST_BAR_HEIGHT } from '@/components/rest-bar';
import { RestDial } from '@/components/rest-dial';
import { SetUndo } from '@/components/set-undo';
import { SavedInput } from '@/components/saved-input';
import { headerIcon } from '@/components/tap-target';
import { WorkoutBar } from '@/components/workout-bar';
import { timelineFrame } from '@/components/exercise-timeline';
import { VoiceButton } from '@/components/voice-button';
import { WorkoutExercise } from '@/components/workout-exercise';
import { WorkoutStats } from '@/components/workout-stats';
import { spacing, useColors } from '@/constants/theme';
import { getEarlierBest, getExercise } from '@/db/exercises';
import { getExerciseSessions } from '@/db/recommend';
import type { WorkoutSet } from '@/db/types';
import { useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import {
  addExercisesToWorkout,
  deleteWorkout,
  finishWorkout,
  getPreviousSets,
  getWorkoutDetail,
  moveWorkoutExercise,
  startRest,
  updateWorkout,
} from '@/db/workouts';
import { DIAL_STEP } from '@/lib/dial';
import { pickExercises } from '@/lib/exercise-pick';
import { exerciseTimes } from '@/lib/exercise-time';
import { fadeIn } from '@/lib/motion';
import { suggestTarget, type Suggestion } from '@/lib/progression';
import { cancelRestAlert, scheduleRestAlert } from '@/lib/rest-alert';
import { stopStopwatch } from '@/lib/stopwatch';
import { setFields, supersetLabels } from '@/lib/set-format';
import { clearUndo } from '@/lib/undo';
import { useScreenReader } from '@/lib/use-screen-reader';
import { finishAskedSince, pauseOf, setVoicePause, useVoiceState } from '@/lib/voice-state';

/**
 * For what comes from earlier workouts: it can't change while this one is open, so it's read once
 * for each list of exercises, and what's showing stays while a longer list loads.
 */
const past = { live: false, keep: true };

/** The workout in progress, or a finished workout when opened with `?id=`. */
export default function WorkoutScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const params = useLocalSearchParams<{ id?: string }>();
  const active = useActiveWorkout();
  // Hold on to the id: once finished, the workout is no longer the active one.
  const [id, setId] = useState(params.id);
  if (!id && active?.id) setId(active.id);
  const found = useQuery((db) => (id ? getWorkoutDetail(db, id) : Promise.resolve(null)), [id]);
  // Kept once it's discarded or deleted, so the page closes with its content and not a blank under its header.
  const [held, setHeld] = useState(found);
  if (found && found !== held) setHeld(found);
  const workout = found ?? held;
  const settings = useSettings();
  const exerciseIds = workout?.exercises.map((e) => e.exercise_id).join(',') ?? '';
  const previous = useQuery(
    async (db) => {
      const map = new Map<string, WorkoutSet[]>();
      if (!id) return map;
      for (const exerciseId of new Set(exerciseIds.split(',').filter(Boolean))) {
        map.set(exerciseId, await getPreviousSets(db, exerciseId, id));
      }
      return map;
    },
    [id, exerciseIds],
    past,
  );
  const kinds = workout?.exercises.map((e) => `${e.exercise_id}:${e.exercise.kind}`).join(',') ?? '';
  // The best set from earlier workouts, per exercise, for marking a new record.
  const earlierBest = useQuery(
    async (db) => {
      const map = new Map<string, number | null>();
      if (!id) return map;
      for (const pair of new Set(kinds.split(',').filter(Boolean))) {
        const [exerciseId] = pair.split(':');
        map.set(exerciseId, await getEarlierBest(db, exerciseId, id));
      }
      return map;
    },
    [id, kinds],
    past,
  );
  const live = workout?.ended_at == null;
  const goal = settings?.training_goal;
  const unit = settings?.unit;
  // A target is rounded to its exercise's own unit, so a change of one asks again.
  const ownUnits = workout?.exercises.map((e) => e.exercise.unit ?? '').join(',') ?? '';
  // What to try next, per exercise, while the workout is running.
  const targets = useQuery(
    async (db) => {
      const map = new Map<string, Suggestion | null>();
      if (!id || !live || !goal || !unit) return map;
      for (const exerciseId of new Set(exerciseIds.split(',').filter(Boolean))) {
        const exercise = await getExercise(db, exerciseId);
        if (!exercise) continue;
        const sessions = await getExerciseSessions(db, exerciseId, id);
        map.set(exerciseId, suggestTarget({ sessions, exercise, goal, unit: exercise.unit ?? unit, now: Date.now() }));
      }
      return map;
    },
    [id, exerciseIds, live, goal, unit, ownUnits],
    past,
  );
  const [confirm, confirmSheet] = useConfirm();
  const screenReader = useScreenReader();
  const [restOpen, setRestOpen] = useState(false);

  const discard = async () => {
    if (!workout || !(await confirm({ title: 'Discard workout?', action: 'Discard' }))) return;
    await cancelRestAlert();
    await deleteWorkout(db, workout.id);
  };

  // From the Finish button, or said aloud, which always asks: a mishearing mustn't end a workout.
  const onFinish = async (said = false) => {
    if (!workout) return;
    const all = workout.exercises.flatMap((e) => e.sets);
    const done = all.filter((s) => s.completed_at != null).length;
    if (done === 0) return discard();
    if (done < all.length) {
      const confirmed = await confirm({ title: 'Discard unchecked sets?', action: 'Finish', cancel: 'Keep Logging' });
      if (!confirmed) return;
    } else if (said && !(await confirm({ title: 'Finish workout?', action: 'Finish', cancel: 'Keep Logging' }))) {
      return;
    }
    await finishWorkout(db, workout.id);
    await cancelRestAlert();
    router.replace({ pathname: '/workout-finish', params: { id: workout.id } });
  };
  const voiceState = useVoiceState();
  const voicePause = pauseOf(voiceState, id);
  // "Finish workout", said on this page or on another that opened it.
  const finishSeen = useRef(voiceState.finishAsked);
  const ready = workout != null && live;
  useEffect(() => {
    if (!ready || !finishAskedSince(finishSeen.current)) return;
    finishSeen.current = voiceState.finishAsked;
    onFinish(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per "Finish workout"
  }, [ready, voiceState.finishAsked]);

  // Nothing to show: the workout was deleted, or there's none in progress to open.
  const gone = id !== undefined && found === null;
  const none = id === undefined && active === null;
  useEffect(() => {
    if (!gone && !none) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [gone, none]);

  // An Undo offered here puts back a set on this page only.
  useEffect(() => clearUndo, []);

  // A stopwatch belongs to a set of a workout still running.
  useEffect(() => {
    if (!live) stopStopwatch();
  }, [live]);

  if (!workout || !settings) return null;

  const labels = supersetLabels(workout.exercises);
  const times = exerciseTimes(workout);
  const empty = workout.exercises.length === 0;
  const frame = timelineFrame(workout, times);

  return (
    <Animated.View entering={fadeIn(180)} style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen
        options={{
          headerBackVisible: !live,
          headerTitle: () => (
            <SavedInput
              value={workout.name}
              required
              onSave={(name) => updateWorkout(db, workout.id, { name })}
              accessibilityLabel="Workout name"
              style={[styles.name, { color: c.text }]}
            />
          ),
          headerLeft: () =>
            live ? (
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  router.back();
                }}
                hitSlop={12}
                accessibilityLabel="Minimize">
                <Icon ios="chevron.down" android="keyboard_arrow_down" color={c.accent} />
              </Pressable>
            ) : null,
          headerRight: () =>
            live ? (
              <View style={styles.headerRight}>
                {live && settings.voice_logging && (
                  <VoiceButton
                    paused={voicePause != null}
                    onPress={() => setVoicePause(workout.id, voicePause ? null : 'manual')}
                  />
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Rest Timer"
                  onPress={() => setRestOpen(true)}
                  style={({ pressed }) => [styles.restTimer, { opacity: pressed ? 0.6 : 1 }]}>
                  <Icon ios="timer" android="timer" color={c.text} />
                </Pressable>
                <Button title="Finish" size="small" header onPress={() => onFinish()} />
              </View>
            ) : Platform.OS === 'ios' ? (
              // Edits save as they happen; Android's back arrow already closes the screen.
              <Button title="Done" size="small" header onPress={() => router.back()} />
            ) : null,
        }}
      />
      <WorkoutStats workout={workout} unit={settings.unit} />
      {/* What's already there when the screen opens doesn't animate in; only what's added later. */}
      <LayoutAnimationConfig skipEntering>
        <KeypadArea
          order={workout.exercises.flatMap((e) => {
            const fields = setFields(e.exercise, e.sets);
            return e.sets.flatMap((s) => fields.map((field) => `${s.id}:${field}`));
          })}>
          <ReorderArea
            items={workout.exercises.map((e) => ({ id: e.id, title: e.exercise.name, badge: labels.get(e.id) }))}
            onMove={(exerciseId, to) => moveWorkoutExercise(db, exerciseId, to)}>
            <KeypadScrollView
              contentInsetAdjustmentBehavior="automatic"
              automaticallyAdjustKeyboardInsets
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[styles.content, empty && styles.fill]}>
              <SavedInput
                value={workout.notes}
                placeholder="Notes"
                placeholderTextColor={c.textSecondary}
                multiline
                onSave={(notes) => updateWorkout(db, workout.id, { notes })}
                style={[styles.notes, { color: c.text }]}
              />

              {empty && <EmptyWorkout workoutId={workout.id} />}

              {workout.exercises.map((entry, index) => (
                <WorkoutExercise
                  key={entry.id}
                  workout={workout}
                  entry={entry}
                  index={index}
                  supersetLabel={labels.get(entry.id)}
                  time={times.get(entry.id)}
                  frame={frame}
                  previous={previous?.get(entry.exercise_id) ?? []}
                  earlierBest={earlierBest?.get(entry.exercise_id) ?? null}
                  target={targets?.get(entry.exercise_id) ?? null}
                  settings={settings}
                  live={live}
                  confirm={confirm}
                  moveInMenu={screenReader}
                />
              ))}

              <Animated.View layout={LinearTransition.duration(220)} style={styles.buttons}>
                {!empty && (
                  <Button
                    title="Add Exercises"
                    variant="tinted"
                    onPress={() =>
                      pickExercises((ids) => addExercisesToWorkout(db, workout.id, ids), {
                        around: workout.exercises.map((e) => e.exercise_id),
                      })
                    }
                  />
                )}
                {live && <Button title="Discard Workout" variant="destructive" onPress={discard} />}
              </Animated.View>
            </KeypadScrollView>
          </ReorderArea>
          {live && <WorkoutBar />}
          <SetUndo above={live && workout.rest_ends_at != null ? REST_BAR_HEIGHT : 0} />
        </KeypadArea>
      </LayoutAnimationConfig>
      <RestDial
        visible={restOpen}
        onClose={() => setRestOpen(false)}
        // A rest started by hand is one that's wanted: it opens on a time even when rests are off.
        seconds={settings.default_rest_seconds || 90}
        min={DIAL_STEP}
        action="Start"
        onDone={async (seconds) => scheduleRestAlert(await startRest(db, workout.id, seconds))}
      />
      {confirmSheet}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.md, gap: spacing.lg, paddingBottom: 160 },
  /** An empty workout's page fills the screen, so what's in it sits in the middle. */
  fill: { flexGrow: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // Its box reaches into the gap, so the icon stays as far from Finish as it was.
  restTimer: { ...headerIcon, alignItems: 'center', marginRight: -(headerIcon.width - 22) / 2 },
  name: { minWidth: 160, fontSize: 18, fontWeight: '700', paddingVertical: 0 },
  notes: { fontSize: 15, paddingVertical: 0, paddingHorizontal: spacing.md },
  buttons: { gap: spacing.md, paddingHorizontal: spacing.md },
});
