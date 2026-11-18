import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { ExerciseBody } from '@/components/body/exercise-body';
import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { ExerciseProgress } from '@/components/exercise-progress';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { Segmented } from '@/components/segmented';
import { headerIcon } from '@/components/tap-target';
import { unitAction } from '@/components/unit-action';
import { useWorkoutBarPadding, WorkoutBar } from '@/components/workout-bar';
import { OwnRestDial, restTitle } from '@/components/rest-dial';
import { radius, spacing, useColors } from '@/constants/theme';
import { deleteExercise, getExercise, getExerciseHistory, mergeExercise, updateExercise } from '@/db/exercises';
import { useQuery, useSettings } from '@/db/use-query';
import { pickExercises } from '@/lib/exercise-pick';
import { equipmentLabel, kindLabel, muscleLabel } from '@/lib/labels';
import { fadeIn } from '@/lib/motion';
import { exerciseMuscles } from '@/lib/muscle-progress';
import { formatSet, setLabels } from '@/lib/set-format';
import { useSheetParams } from '@/lib/sheet-route';

export default function ExerciseDetail() {
  const db = useSQLiteContext();
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Opened over the workout on iOS: what it opens comes up over it too, and so does the kept exercise on merging.
  const sheet = useSheetParams();
  const exercise = useQuery((db) => getExercise(db, id), [id]);
  const history = useQuery((db) => getExerciseHistory(db, id), [id]);
  const settings = useSettings();
  const [confirm, confirmSheet] = useConfirm();
  const [tab, setTab] = useState<'progress' | 'history'>('progress');
  // Every session at once is a long wait on a lift done for years.
  const [sessionsShown, setSessionsShown] = useState(SESSIONS);
  const [restOpen, setRestOpen] = useState(false);
  const worked = useMemo(() => (exercise ? exerciseMuscles(exercise.name, exercise.muscle) : []), [exercise]);
  const barPadding = useWorkoutBarPadding();

  // No such exercise: nothing to show.
  const gone = exercise === null;
  useEffect(() => {
    if (gone && router.canGoBack()) router.back();
  }, [gone]);

  if (!exercise || !history || !settings) return null;

  return (
    <View style={styles.page}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + barPadding }]}>
        <Stack.Screen
          options={{
            title: exercise.name,
            headerLargeTitleEnabled: false,
            headerRight: () => (
              <Menu
                title={exercise.name}
                label="Options"
                actions={[
                  {
                    title: 'Rest Timer',
                    icon: { ios: 'timer', android: 'timer' },
                    value: restTitle(exercise.rest_seconds ?? settings.default_rest_seconds),
                    onPress: () => setRestOpen(true),
                  },
                  exercise.kind !== 'duration' &&
                    unitAction(exercise.unit, settings.unit, (unit) => updateExercise(db, exercise.id, { unit })),
                  exercise.is_custom === 1 && {
                    title: 'Edit Exercise',
                    icon: { ios: 'pencil', android: 'edit' },
                    onPress: () => router.push({ pathname: '/exercise-new', params: { id: exercise.id } }),
                  },
                  exercise.is_custom === 1 && {
                    title: 'Merge Into…',
                    icon: { ios: 'arrow.triangle.merge', android: 'merge' },
                    onPress: () =>
                      pickExercises(
                        async ([keptId]) => {
                          if (!keptId) return;
                          await mergeExercise(db, exercise.id, keptId);
                          // Back from the kept exercise mustn't land on the one that's gone.
                          router.replace({ pathname: '/exercise/[id]', params: { id: keptId, ...sheet } });
                        },
                        { merging: exercise },
                      ),
                  },
                  exercise.is_custom === 1 && {
                    title: 'Delete Exercise',
                    icon: { ios: 'trash', android: 'delete' },
                    destructive: true,
                    onPress: async () => {
                      const title = `Delete “${exercise.name}”?`;
                      if (!(await confirm({ title, action: 'Delete Exercise' }))) return;
                      await deleteExercise(db, exercise.id);
                      router.back();
                    },
                  },
                ]}>
                <View style={headerIcon}>
                  <Icon ios="ellipsis.circle" android="more_vert" color={c.accent} />
                </View>
              </Menu>
            ),
          }}
        />

        <Text style={[styles.meta, { color: c.textSecondary }]}>
          {[
            ...new Set([muscleLabel[exercise.muscle], equipmentLabel[exercise.equipment], kindLabel[exercise.kind]]),
          ].join(' · ')}
        </Text>

        {worked.length > 0 && <ExerciseBody worked={worked} height={BODY_HEIGHT} />}

        <Segmented
          options={[
            { value: 'progress', title: 'Progress' },
            { value: 'history', title: 'History' },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === 'progress' ? (
          <ExerciseProgress kind={exercise.kind} history={history} unit={exercise.unit ?? settings.unit} />
        ) : (
          <Animated.View entering={fadeIn(200)} style={styles.history}>
            {history.length === 0 && <Text style={[styles.empty, { color: c.textSecondary }]}>No workouts</Text>}
            {history.slice(0, sessionsShown).map((session) => {
              const labels = setLabels(session.sets);
              return (
                <View key={session.workout_id} style={[styles.card, { backgroundColor: c.surface }]}>
                  <Text
                    style={[styles.session, { color: c.text }]}
                    onPress={() =>
                      router.push({ pathname: '/history/[id]', params: { id: session.workout_id, ...sheet } })
                    }>
                    {session.workout_name}
                    <Text style={{ color: c.textSecondary }}>
                      {'  '}
                      {new Date(session.ended_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                    </Text>
                  </Text>
                  {session.sets.map((set, i) => (
                    <View key={set.id} style={styles.setRow}>
                      <Text style={[styles.setLabel, { color: c.textSecondary }]}>{labels[i]}</Text>
                      <Text style={[styles.setValue, { color: c.text }]}>
                        {formatSet(set, exercise.kind, exercise.unit ?? settings.unit)}
                      </Text>
                      {set.rpe != null && <Text style={{ color: c.textSecondary }}>@{set.rpe}</Text>}
                    </View>
                  ))}
                </View>
              );
            })}
            {history.length > sessionsShown && (
              <Button title="Show More" variant="plain" onPress={() => setSessionsShown(sessionsShown + SESSIONS)} />
            )}
          </Animated.View>
        )}
        <OwnRestDial
          visible={restOpen}
          onClose={() => setRestOpen(false)}
          own={exercise.rest_seconds}
          fallback={settings.default_rest_seconds}
          onChange={(rest_seconds) => updateExercise(db, exercise.id, { rest_seconds })}
        />
        {confirmSheet}
      </ScrollView>
      {/* Pushed over the workout or the tabs, this page covers their rest bar, so it has its own. */}
      <WorkoutBar />
    </View>
  );
}

const BODY_HEIGHT = 300;
/** Sessions the History tab shows at first, and adds with each Show More. */
const SESSIONS = 20;

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.md },
  meta: { fontSize: 15 },
  history: { gap: spacing.md },
  empty: { fontSize: 15, textAlign: 'center', paddingVertical: spacing.xl },
  card: { borderRadius: radius.group, borderCurve: 'continuous', padding: spacing.md, gap: spacing.sm },
  session: { fontSize: 17, fontWeight: '600' },
  setRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  setLabel: { width: 20, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  setValue: { fontSize: 17, fontVariant: ['tabular-nums'] },
});
