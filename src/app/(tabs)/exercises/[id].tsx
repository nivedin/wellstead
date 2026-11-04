import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { FormGroup, FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { restChoices, restTitle } from '@/components/workout-exercise';
import { radius, spacing, useColors } from '@/constants/theme';
import { deleteExercise, getExercise, getExerciseHistory, updateExercise } from '@/db/exercises';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { equipmentLabel, kindLabel, muscleLabel } from '@/lib/labels';
import { formatSet, setLabels } from '@/lib/set-format';

export default function ExerciseDetail() {
  const db = useSQLiteContext();
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const exercise = useQuery((db) => getExercise(db, id), [id]);
  const history = useQuery((db) => getExerciseHistory(db, id), [id]);
  const settings = useQuery(getSettings, []);

  if (!exercise || !history || !settings) return null;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: exercise.name, headerLargeTitleEnabled: false }} />

      <Text style={[styles.meta, { color: c.textSecondary }]}>
        {muscleLabel[exercise.muscle]} · {equipmentLabel[exercise.equipment]} · {kindLabel[exercise.kind]}
      </Text>

      <FormGroup>
        <Menu
          fill
          actions={[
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
          ]}>
          <FormRow label="Rest Timer" value={restTitle(exercise.rest_seconds ?? settings.default_rest_seconds)} />
        </Menu>
      </FormGroup>

      {history.map((session) => {
        const labels = setLabels(session.sets);
        return (
          <View key={session.workout_id} style={[styles.card, { backgroundColor: c.surface }]}>
            <Text
              style={[styles.session, { color: c.text }]}
              onPress={() => router.push({ pathname: '/history/[id]', params: { id: session.workout_id } })}>
              {session.workout_name}
              <Text style={{ color: c.textSecondary }}>
                {'  '}
                {new Date(session.ended_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
              </Text>
            </Text>
            {session.sets.map((set, i) => (
              <View key={set.id} style={styles.setRow}>
                <Text style={[styles.setLabel, { color: c.textSecondary }]}>{labels[i]}</Text>
                <Text style={[styles.setValue, { color: c.text }]}>{formatSet(set, exercise.kind, settings.unit)}</Text>
                {set.rpe != null && <Text style={{ color: c.textSecondary }}>@{set.rpe}</Text>}
              </View>
            ))}
          </View>
        );
      })}

      {exercise.is_custom === 1 && (
        <Button
          title="Delete Exercise"
          variant="destructive"
          onPress={() =>
            Alert.alert(`Delete “${exercise.name}”?`, undefined, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  await deleteExercise(db, exercise.id);
                  router.back();
                },
              },
            ])
          }
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  meta: { fontSize: 15 },
  card: { borderRadius: radius.group, borderCurve: 'continuous', padding: spacing.md, gap: spacing.sm },
  session: { fontSize: 17, fontWeight: '600' },
  setRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  setLabel: { width: 20, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  setValue: { fontSize: 17, fontVariant: ['tabular-nums'] },
});
