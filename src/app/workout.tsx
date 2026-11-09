import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated';

import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { KeypadArea, KeypadScrollView } from '@/components/keypad';
import { Menu } from '@/components/menu';
import { ReorderArea } from '@/components/reorder';
import { WorkoutBar } from '@/components/workout-bar';
import { restChoices, restTitle, WorkoutExercise } from '@/components/workout-exercise';
import { WorkoutStats } from '@/components/workout-stats';
import { spacing, useColors } from '@/constants/theme';
import { getEarlierSets, getExercise } from '@/db/exercises';
import { getExerciseSessions } from '@/db/recommend';
import { getSettings } from '@/db/settings';
import type { ExerciseKind, WorkoutSet } from '@/db/types';
import { useQuery } from '@/db/use-query';
import {
  addExercisesToWorkout,
  deleteWorkout,
  finishWorkout,
  getActiveWorkout,
  getPreviousSets,
  getWorkoutDetail,
  moveWorkoutExercise,
  startRest,
  updateWorkout,
} from '@/db/workouts';
import { pickExercises } from '@/lib/exercise-pick';
import { setScore } from '@/lib/progress';
import { suggestTarget, type Suggestion } from '@/lib/progression';
import { cancelRestAlert, scheduleRestAlert } from '@/lib/rest-alert';
import { setFields, supersetLabels } from '@/lib/set-format';

/** The workout in progress, or a finished workout when opened with `?id=`. */
export default function WorkoutScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const params = useLocalSearchParams<{ id?: string }>();
  const active = useQuery(getActiveWorkout, []);
  // Hold on to the id: once finished, the workout is no longer the active one.
  const [id, setId] = useState(params.id);
  if (!id && active?.id) setId(active.id);
  const workout = useQuery((db) => (id ? getWorkoutDetail(db, id) : Promise.resolve(null)), [id]);
  const settings = useQuery(getSettings, []);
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
  );
  const kinds = workout?.exercises.map((e) => `${e.exercise_id}:${e.exercise.kind}`).join(',') ?? '';
  // The best set from earlier workouts, per exercise, for marking a new record.
  const earlierBest = useQuery(
    async (db) => {
      const map = new Map<string, number | null>();
      if (!id) return map;
      for (const pair of new Set(kinds.split(',').filter(Boolean))) {
        const [exerciseId, kind] = pair.split(':') as [string, ExerciseKind];
        const scores = (await getEarlierSets(db, exerciseId, id)).map((s) => setScore(s, kind));
        map.set(exerciseId, scores.length > 0 ? Math.max(...scores) : null);
      }
      return map;
    },
    [id, kinds],
  );
  const live = workout?.ended_at == null;
  const goal = settings?.training_goal;
  const unit = settings?.unit;
  // What to try next, per exercise, while the workout is running.
  const targets = useQuery(
    async (db) => {
      const map = new Map<string, Suggestion | null>();
      if (!id || !live || !goal || !unit) return map;
      for (const exerciseId of new Set(exerciseIds.split(',').filter(Boolean))) {
        const exercise = await getExercise(db, exerciseId);
        if (!exercise) continue;
        const sessions = await getExerciseSessions(db, exerciseId, id);
        map.set(exerciseId, suggestTarget({ sessions, exercise, goal, unit, now: Date.now() }));
      }
      return map;
    },
    [id, exerciseIds, live, goal, unit],
  );
  const [confirm, confirmSheet] = useConfirm();

  const gone = id !== undefined && workout === null;
  useEffect(() => {
    if (gone && router.canGoBack()) router.back();
  }, [gone]);

  if (!workout || !settings) return null;

  const labels = supersetLabels(workout.exercises);
  const sets = workout.exercises.flatMap((e) => e.sets);
  const doneCount = sets.filter((s) => s.completed_at != null).length;

  const finish = async () => {
    await finishWorkout(db, workout.id);
    await cancelRestAlert();
    router.replace({ pathname: '/workout-finish', params: { id: workout.id } });
  };

  const discard = async () => {
    if (!(await confirm({ title: 'Discard workout?', action: 'Discard' }))) return;
    await cancelRestAlert();
    await deleteWorkout(db, workout.id);
  };

  const onFinish = async () => {
    if (doneCount === 0) return discard();
    if (doneCount < sets.length) {
      const confirmed = await confirm({ title: 'Discard unchecked sets?', action: 'Finish', cancel: 'Keep Logging' });
      if (!confirmed) return;
    }
    finish();
  };

  return (
    <Animated.View entering={FadeIn.duration(180)} style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen
        options={{
          headerBackVisible: !live,
          headerTitle: () => (
            <TextInput
              defaultValue={workout.name}
              onEndEditing={(e) => updateWorkout(db, workout.id, { name: e.nativeEvent.text })}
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
                <Menu
                  title="Rest Timer"
                  actions={restChoices
                    .filter((seconds) => seconds > 0)
                    .map((seconds) => ({
                      title: restTitle(seconds),
                      onPress: async () => {
                        await startRest(db, workout.id, seconds);
                        scheduleRestAlert(Date.now() + seconds * 1000);
                      },
                    }))}>
                  <View accessibilityLabel="Rest Timer">
                    <Icon ios="timer" android="timer" color={c.text} />
                  </View>
                </Menu>
                <Button title="Finish" size="small" onPress={onFinish} />
              </View>
            ) : Platform.OS === 'ios' ? (
              // Edits save as they happen; Android's back arrow already closes the screen.
              <Button title="Done" size="small" onPress={() => router.back()} />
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
              contentContainerStyle={styles.content}>
              <TextInput
                defaultValue={workout.notes}
                placeholder="Notes"
                placeholderTextColor={c.textSecondary}
                multiline
                onChangeText={(notes) => updateWorkout(db, workout.id, { notes })}
                style={[styles.notes, { color: c.text }]}
              />

              {workout.exercises.map((entry, index) => (
                <WorkoutExercise
                  key={entry.id}
                  workout={workout}
                  entry={entry}
                  index={index}
                  supersetLabel={labels.get(entry.id)}
                  previous={previous?.get(entry.exercise_id) ?? []}
                  earlierBest={earlierBest?.get(entry.exercise_id) ?? null}
                  target={targets?.get(entry.exercise_id) ?? null}
                  settings={settings}
                  live={live}
                />
              ))}

              <Animated.View layout={LinearTransition.duration(220)} style={styles.buttons}>
                <Button
                  title="Add Exercises"
                  variant="tinted"
                  onPress={() =>
                    pickExercises((ids) => addExercisesToWorkout(db, workout.id, ids), {
                      around: workout.exercises.map((e) => e.exercise_id),
                    })
                  }
                />
                {live && <Button title="Discard Workout" variant="destructive" onPress={discard} />}
              </Animated.View>
            </KeypadScrollView>
          </ReorderArea>
          {live && <WorkoutBar />}
        </KeypadArea>
      </LayoutAnimationConfig>
      {confirmSheet}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.md, gap: spacing.lg, paddingBottom: 160 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { minWidth: 160, fontSize: 18, fontWeight: '700', paddingVertical: 0 },
  notes: { fontSize: 15, paddingVertical: 0, paddingHorizontal: spacing.md },
  buttons: { gap: spacing.md, paddingHorizontal: spacing.md },
});
