import { FlashList } from '@shopify/flash-list';
import { router, Stack } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, spacing, useColors } from '@/constants/theme';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { listHistory, type WorkoutSummary } from '@/db/workouts';
import { formatDuration, toDisplayWeight } from '@/lib/units';

type Item = { type: 'month'; title: string } | { type: 'workout'; workout: WorkoutSummary };

export default function HistoryScreen() {
  const c = useColors();
  const history = useQuery(listHistory, []);
  const settings = useQuery(getSettings, []);

  const items: Item[] = [];
  let month = '';
  for (const workout of history ?? []) {
    const title = new Date(workout.started_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (title !== month) items.push({ type: 'month', title: (month = title) });
    items.push({ type: 'workout', workout });
  }

  return (
    <>
      <Stack.Screen options={{ title: 'History' }} />
      <FlashList
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        data={items}
        getItemType={(item) => item.type}
        keyExtractor={(item) => (item.type === 'month' ? item.title : item.workout.id)}
        renderItem={({ item }) => {
          if (item.type === 'month') {
            return <Text style={[styles.month, { color: c.text }]}>{item.title}</Text>;
          }
          const w = item.workout;
          const date = new Date(w.started_at).toLocaleDateString(undefined, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          });
          const duration = formatDuration(((w.ended_at ?? w.started_at) - w.started_at) / 1000);
          return (
            <Pressable
              onPress={() => router.push({ pathname: '/history/[id]', params: { id: w.id } })}
              style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}>
              <View style={styles.cardTop}>
                <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                  {w.name}
                </Text>
                <Text style={[styles.date, { color: c.textSecondary }]}>{date}</Text>
              </View>
              <Text style={[styles.stats, { color: c.textSecondary }]}>
                {duration} · {w.set_count} sets
                {w.volume_kg > 0 && settings
                  ? ` · ${Math.round(toDisplayWeight(w.volume_kg, settings.unit)).toLocaleString()} ${settings.unit}`
                  : ''}
              </Text>
              {w.exercise_names && (
                <Text style={[styles.exercises, { color: c.text }]} numberOfLines={2}>
                  {w.exercise_names}
                </Text>
              )}
            </Pressable>
          );
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl },
  month: { fontSize: 20, fontWeight: '700', marginTop: spacing.md, marginBottom: spacing.sm },
  card: {
    borderRadius: radius.group,
    borderCurve: 'continuous',
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  cardTop: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  name: { flex: 1, fontSize: 17, fontWeight: '600' },
  date: { fontSize: 15 },
  stats: { fontSize: 15, fontVariant: ['tabular-nums'] },
  exercises: { fontSize: 15 },
});
