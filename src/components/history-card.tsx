import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Stat } from '@/components/stat';
import { WorkoutMenu } from '@/components/workout-menu';
import { radius, spacing, useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import type { WorkoutSummary } from '@/db/workouts';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';

/** A finished workout in the History list: name, date, its numbers and first exercises, and its menu. */
export function HistoryCard({ workout: w, unit, canCopy }: { workout: WorkoutSummary; unit: Unit; canCopy: boolean }) {
  const c = useColors();
  const date = new Date(w.started_at).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const shown = w.exercises.slice(0, 3);
  const more = w.exercises.length - shown.length;

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/train/history/[id]', params: { id: w.id } })}
      style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}>
      <View style={styles.heading}>
        <View style={styles.title}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
            {w.name}
          </Text>
          <Text style={[styles.date, { color: c.textSecondary }]}>{date}</Text>
        </View>
        <WorkoutMenu workoutId={w.id} canCopy={canCopy}>
          <View style={styles.more} accessibilityLabel="Options">
            <Icon ios="ellipsis" android="more_horiz" color={c.textSecondary} />
          </View>
        </WorkoutMenu>
      </View>

      <View style={styles.stats}>
        <Stat label="Time" value={formatHoursMinutes(((w.ended_at ?? w.started_at) - w.started_at) / 1000)} />
        {w.volume_kg > 0 && (
          <Stat label="Volume" value={`${Math.round(toDisplayWeight(w.volume_kg, unit)).toLocaleString()} ${unit}`} />
        )}
        {w.record_count > 0 && <Stat label="Records" value={String(w.record_count)} trophy />}
      </View>

      {shown.length > 0 && (
        <View style={[styles.exercises, { borderTopColor: c.separator }]}>
          {shown.map((e, i) => (
            <Text key={i} style={[styles.exercise, { color: c.text }]} numberOfLines={1}>
              <Text style={{ color: c.textSecondary }}>
                {e.set_count} {e.set_count === 1 ? 'set' : 'sets'}
              </Text>
              {'  '}
              {e.name}
            </Text>
          ))}
          {more > 0 && (
            <Text style={[styles.seeMore, { color: c.textSecondary }]}>
              See {more} more {more === 1 ? 'exercise' : 'exercises'}
            </Text>
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.md,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    padding: spacing.md,
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { flex: 1 },
  // A bigger target than the icon, pulled back so the icon lines up with the card's edge.
  more: { padding: spacing.sm, margin: -spacing.sm },
  name: { fontSize: 20, fontWeight: '700' },
  date: { fontSize: 15, marginTop: 2 },
  stats: { flexDirection: 'row', gap: spacing.xl },
  exercises: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, gap: spacing.sm },
  exercise: { fontSize: 16 },
  seeMore: { fontSize: 15, textAlign: 'center', marginTop: spacing.xs },
});
