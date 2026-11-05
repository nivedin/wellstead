import { FlashList } from '@shopify/flash-list';
import { router, Stack } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { GradientHeader, StatusBarCover, useScrolledPast } from '@/components/gradient-header';
import { Icon } from '@/components/icon';
import { WorkoutMenu } from '@/components/workout-menu';
import { radius, spacing, useColors } from '@/constants/theme';
import { getSettings } from '@/db/settings';
import type { Unit } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { getActiveWorkout, listHistory, type WorkoutSummary } from '@/db/workouts';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';

type Item = { type: 'month'; title: string } | { type: 'workout'; workout: WorkoutSummary };

export default function HistoryScreen() {
  const c = useColors();
  const history = useQuery(listHistory, []);
  const settings = useQuery(getSettings, []);
  const active = useQuery(getActiveWorkout, []);
  const { scrolledPast, onLayout, onScroll } = useScrolledPast();

  const items: Item[] = [];
  let month = '';
  for (const workout of history ?? []) {
    const title = new Date(workout.started_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (title !== month) items.push({ type: 'month', title: (month = title) });
    items.push({ type: 'workout', workout });
  }

  return (
    <>
      <Stack.Screen options={{ title: 'History', headerShown: false }} />
      <FlashList
        ListHeaderComponent={<GradientHeader title="History" onLayout={onLayout} />}
        scrollEventThrottle={16}
        onScroll={onScroll}
        contentContainerStyle={styles.content}
        data={items}
        getItemType={(item) => item.type}
        keyExtractor={(item) => (item.type === 'month' ? item.title : item.workout.id)}
        renderItem={({ item }) => {
          if (item.type === 'month') {
            return <Text style={[styles.month, { color: c.text }]}>{item.title}</Text>;
          }
          return settings ? (
            <WorkoutCard workout={item.workout} unit={settings.unit} canCopy={active === null} />
          ) : null;
        }}
      />
      <StatusBarCover scrolledPast={scrolledPast} />
    </>
  );
}

function WorkoutCard({ workout: w, unit, canCopy }: { workout: WorkoutSummary; unit: Unit; canCopy: boolean }) {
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
      onPress={() => router.push({ pathname: '/history/[id]', params: { id: w.id } })}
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

function Stat({ label, value, trophy }: { label: string; value: string; trophy?: boolean }) {
  const c = useColors();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statLabel, { color: c.textSecondary }]}>{label}</Text>
      <View style={styles.statValueRow}>
        {trophy && <Icon ios="trophy.fill" android="emoji_events" size={18} color={GOLD} />}
        <Text style={[styles.statValue, { color: c.text }]}>{value}</Text>
      </View>
    </View>
  );
}

/** The gold of the first-place medal on the exercise screen. */
const GOLD = '#D9A53A';

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xl },
  month: {
    fontSize: 20,
    fontWeight: '700',
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.md,
  },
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
  stat: { gap: 2 },
  statLabel: { fontSize: 13 },
  statValueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statValue: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  exercises: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, gap: spacing.sm },
  exercise: { fontSize: 16 },
  seeMore: { fontSize: 15, textAlign: 'center', marginTop: spacing.xs },
});
