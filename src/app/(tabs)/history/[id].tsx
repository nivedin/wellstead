import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { radius, spacing, useColors } from '@/constants/theme';
import { getSettings } from '@/db/settings';
import { saveWorkoutAsTemplate } from '@/db/templates';
import { useQuery } from '@/db/use-query';
import { deleteWorkout, getWorkoutDetail } from '@/db/workouts';
import { formatSet, setLabels, supersetLabels } from '@/lib/set-format';
import { formatDuration } from '@/lib/units';

export default function WorkoutDetailScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const workout = useQuery((db) => getWorkoutDetail(db, id), [id]);
  const settings = useQuery(getSettings, []);

  if (!workout || !settings) return null;

  const labels = supersetLabels(workout.exercises);
  const started = new Date(workout.started_at);
  const duration = formatDuration(((workout.ended_at ?? workout.started_at) - workout.started_at) / 1000);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          title: workout.name,
          headerLargeTitleEnabled: false,
          headerRight: () => (
            <Menu
              actions={[
                {
                  title: 'Edit Workout',
                  icon: 'pencil',
                  onPress: () => router.push({ pathname: '/workout', params: { id: workout.id } }),
                },
                {
                  title: 'Save as Template',
                  icon: 'doc.badge.plus',
                  onPress: async () => {
                    const templateId = await saveWorkoutAsTemplate(db, workout.id);
                    if (templateId) router.push({ pathname: '/template/[id]', params: { id: templateId } });
                  },
                },
                {
                  title: 'Delete Workout',
                  icon: 'trash',
                  destructive: true,
                  onPress: () =>
                    Alert.alert('Delete workout?', undefined, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: async () => {
                          await deleteWorkout(db, workout.id);
                          router.back();
                        },
                      },
                    ]),
                },
              ]}>
              <View style={styles.headerButton}>
                <Icon ios="ellipsis.circle" android="more_vert" color={c.accent} />
              </View>
            </Menu>
          ),
        }}
      />

      <Text style={[styles.meta, { color: c.textSecondary }]}>
        {started.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} ·{' '}
        {started.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · {duration}
      </Text>
      {workout.notes !== '' && <Text style={[styles.notes, { color: c.text }]}>{workout.notes}</Text>}

      {workout.exercises.map((entry) => {
        const setLabelList = setLabels(entry.sets);
        return (
          <View key={entry.id} style={[styles.card, { backgroundColor: c.surface }]}>
            <View style={styles.header}>
              {labels.get(entry.id) && (
                <Text style={[styles.badge, { color: c.accent, backgroundColor: c.accentTint }]}>
                  {labels.get(entry.id)}
                </Text>
              )}
              <Text
                style={[styles.exercise, { color: c.accent }]}
                onPress={() => router.push({ pathname: '/exercises/[id]', params: { id: entry.exercise_id } })}>
                {entry.exercise.name}
              </Text>
            </View>
            {entry.notes !== '' && <Text style={[styles.notes, { color: c.textSecondary }]}>{entry.notes}</Text>}
            {entry.sets.map((set, i) => (
              <View key={set.id} style={styles.setRow}>
                <Text
                  style={[
                    styles.setLabel,
                    { color: set.tag === 'drop' || set.tag === 'failure' ? c.accent : c.textSecondary },
                  ]}>
                  {setLabelList[i]}
                </Text>
                <Text style={[styles.setValue, { color: c.text }]}>
                  {formatSet(set, entry.exercise.kind, settings.unit)}
                </Text>
                {set.rpe != null && <Text style={[styles.rpe, { color: c.textSecondary }]}>@{set.rpe}</Text>}
              </View>
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  headerButton: { padding: 2 },
  meta: { fontSize: 15 },
  notes: { fontSize: 15 },
  card: { borderRadius: radius.group, borderCurve: 'continuous', padding: spacing.md, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: { fontSize: 13, fontWeight: '700', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 6 },
  exercise: { flex: 1, fontSize: 17, fontWeight: '600' },
  setRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  setLabel: { width: 20, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  setValue: { fontSize: 17, fontVariant: ['tabular-nums'] },
  rpe: { fontSize: 15, fontVariant: ['tabular-nums'] },
});
