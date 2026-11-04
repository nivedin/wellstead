import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated';

import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { KeypadArea, KeypadScrollView } from '@/components/keypad';
import { ReorderArea } from '@/components/reorder';
import { RestBar } from '@/components/rest-bar';
import { WorkoutExercise } from '@/components/workout-exercise';
import { spacing, useColors } from '@/constants/theme';
import { getEarlierSets } from '@/db/exercises';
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
  updateWorkout,
} from '@/db/workouts';
import { pickExercises } from '@/lib/exercise-pick';
import { setScore } from '@/lib/progress';
import { cancelRestAlert } from '@/lib/rest-alert';
import { supersetLabels } from '@/lib/set-format';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';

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
  const now = useNow(live);
  const [confirm, confirmSheet] = useConfirm();

  const gone = id !== undefined && workout === null;
  useEffect(() => {
    if (!gone) return;
    // Opened straight to this screen (a link or a notification), there's nothing underneath to go back to.
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [gone]);

  if (!workout || !settings) return <Stack.Screen options={{ title: '' }} />;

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
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen
        options={{
          title: live ? formatDuration((now - workout.started_at) / 1000) : 'Edit Workout',
          headerLeft: () =>
            live ? (
              <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Minimize">
                <Icon ios="chevron.down" android="keyboard_arrow_down" color={c.accent} />
              </Pressable>
            ) : null,
          headerRight: () =>
            live ? (
              <Button title="Finish" size="small" onPress={onFinish} />
            ) : Platform.OS === 'ios' ? (
              // Edits save as they happen; Android's back arrow already closes the screen.
              <Button title="Done" size="small" onPress={() => router.back()} />
            ) : null,
        }}
      />
      {/* What's already there when the screen opens doesn't animate in; only what's added later. */}
      <LayoutAnimationConfig skipEntering>
        <KeypadArea
          order={workout.exercises.flatMap((e) =>
            e.sets.flatMap((s) =>
              e.exercise.kind === 'duration' ? [`${s.id}:time`] : [`${s.id}:weight`, `${s.id}:reps`],
            ),
          )}>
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
                defaultValue={workout.name}
                onEndEditing={(e) => updateWorkout(db, workout.id, { name: e.nativeEvent.text })}
                style={[styles.name, { color: c.text }]}
              />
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
                  settings={settings}
                  live={live}
                />
              ))}

              <Animated.View layout={LinearTransition.duration(220)} style={styles.buttons}>
                <Button
                  title="Add Exercises"
                  variant="tinted"
                  onPress={() => pickExercises((ids) => addExercisesToWorkout(db, workout.id, ids))}
                />
                {live && <Button title="Discard Workout" variant="destructive" onPress={discard} />}
              </Animated.View>
            </KeypadScrollView>
          </ReorderArea>
          {live && <RestBar workout={workout} />}
        </KeypadArea>
      </LayoutAnimationConfig>
      {confirmSheet}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: 160 },
  name: { fontSize: 28, fontWeight: '700', paddingVertical: 0 },
  notes: { fontSize: 17, paddingVertical: 0, marginTop: -spacing.sm },
  buttons: { gap: spacing.md },
});
