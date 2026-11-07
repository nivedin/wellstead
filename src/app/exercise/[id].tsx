import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ExerciseBody } from '@/components/body/exercise-body';
import { useConfirm } from '@/components/confirm';
import { ExerciseProgress } from '@/components/exercise-progress';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { restChoices, restTitle } from '@/components/workout-exercise';
import { radius, spacing, useColors } from '@/constants/theme';
import { deleteExercise, getExercise, getExerciseHistory, updateExercise } from '@/db/exercises';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { equipmentLabel, kindLabel, muscleLabel } from '@/lib/labels';
import { exerciseMuscles } from '@/lib/muscle-progress';
import { formatSet, setLabels } from '@/lib/set-format';

export default function ExerciseDetail() {
  const db = useSQLiteContext();
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const exercise = useQuery((db) => getExercise(db, id), [id]);
  const history = useQuery((db) => getExerciseHistory(db, id), [id]);
  const settings = useQuery(getSettings, []);
  const [confirm, confirmSheet] = useConfirm();
  const [tab, setTab] = useState<'progress' | 'history'>('progress');
  const worked = useMemo(() => (exercise ? exerciseMuscles(exercise.name, exercise.muscle) : []), [exercise]);

  if (!exercise || !history || !settings) return null;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          title: exercise.name,
          headerLargeTitleEnabled: false,
          headerRight: () => (
            <Menu
              title={exercise.name}
              actions={[
                {
                  title: 'Rest Timer',
                  icon: { ios: 'timer', android: 'timer' },
                  value: restTitle(exercise.rest_seconds ?? settings.default_rest_seconds),
                  actions: [
                    {
                      title: `Default (${restTitle(settings.default_rest_seconds)})`,
                      selected: exercise.rest_seconds == null,
                      onPress: () => updateExercise(db, exercise.id, { rest_seconds: null }),
                    },
                    ...restChoices.map((s) => ({
                      title: restTitle(s),
                      selected: exercise.rest_seconds === s,
                      onPress: () => updateExercise(db, exercise.id, { rest_seconds: s }),
                    })),
                  ],
                },
                exercise.is_custom === 1 && {
                  title: 'Delete Exercise',
                  icon: { ios: 'trash', android: 'delete' },
                  destructive: true,
                  onPress: async () => {
                    if (!(await confirm({ title: `Delete “${exercise.name}”?`, action: 'Delete Exercise' }))) return;
                    await deleteExercise(db, exercise.id);
                    router.back();
                  },
                },
              ]}>
              <View style={styles.headerButton} accessibilityLabel="More">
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

      <View style={styles.tabs}>
        {(['progress', 'history'] as const).map((t) => (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityState={{ selected: t === tab }}
            onPress={() => setTab(t)}
            style={[styles.tab, { backgroundColor: t === tab ? c.text : c.surface }]}>
            <Text style={[styles.tabTitle, { color: t === tab ? c.background : c.text }]}>
              {t === 'progress' ? 'Progress' : 'History'}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'progress' ? (
        <ExerciseProgress kind={exercise.kind} history={history} unit={settings.unit} />
      ) : (
        <Animated.View entering={FadeIn.duration(200)} style={styles.history}>
          {history.length === 0 && <Text style={[styles.empty, { color: c.textSecondary }]}>No workouts</Text>}
          {history.map((session) => {
            const labels = setLabels(session.sets);
            return (
              <View key={session.workout_id} style={[styles.card, { backgroundColor: c.surface }]}>
                <Text
                  style={[styles.session, { color: c.text }]}
                  onPress={() => router.push({ pathname: '/train/history/[id]', params: { id: session.workout_id } })}>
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
                      {formatSet(set, exercise.kind, settings.unit)}
                    </Text>
                    {set.rpe != null && <Text style={{ color: c.textSecondary }}>@{set.rpe}</Text>}
                  </View>
                ))}
              </View>
            );
          })}
        </Animated.View>
      )}
      {confirmSheet}
    </ScrollView>
  );
}

const BODY_HEIGHT = 300;

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  headerButton: { padding: 2 },
  meta: { fontSize: 15 },
  tabs: { flexDirection: 'row', gap: spacing.sm },
  tab: { height: 36, paddingHorizontal: spacing.md, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  tabTitle: { fontSize: 15, fontWeight: '600' },
  history: { gap: spacing.md },
  empty: { fontSize: 15, textAlign: 'center', paddingVertical: spacing.xl },
  card: { borderRadius: radius.group, borderCurve: 'continuous', padding: spacing.md, gap: spacing.sm },
  session: { fontSize: 17, fontWeight: '600' },
  setRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  setLabel: { width: 20, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  setValue: { fontSize: 17, fontVariant: ['tabular-nums'] },
});
