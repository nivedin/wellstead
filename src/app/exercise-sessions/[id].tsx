import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { SessionRow } from '@/components/exercise/history-section';
import { useWorkoutBarPadding, WorkoutBar } from '@/components/workout-bar';
import { radius, spacing, useColors } from '@/constants/theme';
import { getExercise, getExerciseHistory } from '@/db/exercises';
import { useQuery, useSettings } from '@/db/use-query';
import { recordSessions } from '@/lib/exercise-stats';

/** Every workout with the exercise, newest first, each opening its workout. */
export default function ExerciseSessions() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const exercise = useQuery((db) => getExercise(db, id), [id]);
  const history = useQuery((db) => getExerciseHistory(db, id), [id]);
  const settings = useSettings();
  const barPadding = useWorkoutBarPadding();
  const sessions = useMemo(() => history?.map((s) => ({ ...s, at: s.ended_at })) ?? [], [history]);
  const records = useMemo(() => (exercise ? recordSessions(sessions, exercise.kind) : new Set<string>()), [sessions, exercise]);

  if (!exercise || !settings) return null;
  const last = sessions.length - 1;
  return (
    <View style={styles.page}>
      <Stack.Screen options={{ title: 'All Sessions', headerLargeTitleEnabled: false }} />
      <FlatList
        data={sessions}
        keyExtractor={(s) => s.workout_id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + barPadding }]}
        renderItem={({ item, index }) => (
          <View
            style={[
              { backgroundColor: c.surface },
              index === 0 && styles.top,
              index === last && styles.bottom,
            ]}>
            <SessionRow
              session={item}
              kind={exercise.kind}
              unit={exercise.unit ?? settings.unit}
              record={records.has(item.workout_id)}
              first={index === 0}
            />
          </View>
        )}
      />
      <WorkoutBar />
    </View>
  );
}

const corner = radius.hero / 1.6;

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { padding: 20 },
  top: { borderTopLeftRadius: corner, borderTopRightRadius: corner, borderCurve: 'continuous', overflow: 'hidden' },
  bottom: { borderBottomLeftRadius: corner, borderBottomRightRadius: corner, borderCurve: 'continuous', overflow: 'hidden' },
});
