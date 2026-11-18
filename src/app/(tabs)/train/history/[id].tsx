import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SetRows } from '@/components/set-rows';
import { Stat } from '@/components/stat';
import { headerIcon } from '@/components/tap-target';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { WorkoutMenu } from '@/components/workout-menu';
import { radius, spacing, useColors } from '@/constants/theme';
import { useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import { getFinishSummary, getWorkoutDetail } from '@/db/workouts';
import { muscleLabel } from '@/lib/labels';
import { muscleSplit } from '@/lib/muscle-split';
import { useSheetParams } from '@/lib/sheet-route';
import { supersetLabels } from '@/lib/set-format';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';

/** Muscles shown before "Show more". */
const SPLIT_SHOWN = 3;

export default function WorkoutDetailScreen() {
  const c = useColors();
  const barPadding = useWorkoutBarPadding();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Opened over the workout on iOS, by way of an exercise's page: what it opens comes up over it too.
  const sheet = useSheetParams();
  const workout = useQuery((db) => getWorkoutDetail(db, id), [id]);
  const summary = useQuery((db) => getFinishSummary(db, id), [id]);
  const settings = useSettings();
  const active = useActiveWorkout();
  const [allMuscles, setAllMuscles] = useState(false);

  // Deleted, here or from its menu, or not finished: there's nothing to show, so back to the list.
  const gone = workout === null || summary === null;
  useEffect(() => {
    if (gone && router.canGoBack()) router.back();
  }, [gone]);

  if (!workout || !summary || !settings) return null;

  const unit = settings.unit;
  const labels = supersetLabels(workout.exercises);
  const records = new Set(summary.record_set_ids);
  const split = muscleSplit(workout.exercises);
  const hiddenMuscles = split.length - SPLIT_SHOWN;
  const started = new Date(workout.started_at);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + barPadding }]}>
      <Stack.Screen
        options={{
          title: '',
          headerLargeTitleEnabled: false,
          headerRight: () => (
            <WorkoutMenu workoutId={workout.id} canCopy={active === null}>
              <View style={headerIcon}>
                <Icon ios="ellipsis.circle" android="more_vert" color={c.accent} />
              </View>
            </WorkoutMenu>
          ),
        }}
      />

      <View style={styles.top}>
        <Text style={[styles.date, { color: c.textSecondary }]}>
          {started.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}{' '}
          · {started.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
        </Text>
        <Text style={[styles.name, { color: c.text }]}>{workout.name}</Text>
        {workout.notes !== '' && <Text style={[styles.notes, { color: c.text }]}>{workout.notes}</Text>}
      </View>

      <View style={styles.stats}>
        <Stat style={styles.stat} label="Time" value={formatHoursMinutes(summary.seconds)} />
        {summary.volume_kg > 0 && (
          <Stat
            style={styles.stat}
            label="Volume"
            value={`${Math.round(toDisplayWeight(summary.volume_kg, unit)).toLocaleString()} ${unit}`}
          />
        )}
        <Stat style={styles.stat} label="Sets" value={String(summary.set_count)} />
        {summary.record_count > 0 && (
          <Stat style={styles.stat} label="Records" value={String(summary.record_count)} trophy />
        )}
      </View>

      {split.length > 0 && (
        <View style={[styles.section, styles.rule, { borderTopColor: c.separator }]}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>Muscle Split</Text>
          {(allMuscles ? split : split.slice(0, SPLIT_SHOWN)).map(({ muscle, share }) => (
            <View key={muscle} style={styles.muscle}>
              <Text style={[styles.muscleName, { color: c.text }]}>{muscleLabel[muscle]}</Text>
              <View style={styles.barRow}>
                {/* Scaled so a muscle with every set still leaves room for its label. */}
                <View style={[styles.bar, { width: `${share * 80}%`, backgroundColor: c.accent }]} />
                <Text style={[styles.share, { color: c.textSecondary }]}>{Math.round(share * 100)}%</Text>
              </View>
            </View>
          ))}
          {hiddenMuscles > 0 && (
            <Pressable hitSlop={8} onPress={() => setAllMuscles(!allMuscles)} style={styles.toggle}>
              <Text style={[styles.toggleText, { color: c.accent }]}>
                {allMuscles ? 'Show less' : `Show ${hiddenMuscles} more`}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>Exercises</Text>
        {workout.exercises.map((entry) => {
          return (
            <View key={entry.id} style={[styles.card, { backgroundColor: c.surface }]}>
              <Pressable
                onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: entry.exercise_id, ...sheet } })}
                style={({ pressed }) => [styles.exerciseHeader, { opacity: pressed ? 0.6 : 1 }]}>
                {labels.get(entry.id) && (
                  <Text style={[styles.badge, { color: c.accent, backgroundColor: c.accentTint }]}>
                    {labels.get(entry.id)}
                  </Text>
                )}
                <Text style={[styles.exercise, { color: c.accent }]} numberOfLines={2}>
                  {entry.exercise.name}
                </Text>
                <Icon ios="chevron.right" android="chevron_right" size={18} color={c.textSecondary} />
              </Pressable>
              {entry.notes !== '' && <Text style={[styles.notes, { color: c.textSecondary }]}>{entry.notes}</Text>}

              <SetRows
                sets={entry.sets}
                kind={entry.exercise.kind}
                unit={entry.exercise.unit ?? unit}
                stripe={c.inset}
                isRecord={(set) => records.has(set.id)}
              />
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  top: { gap: spacing.xs },
  date: { fontSize: 15 },
  name: { fontSize: 28, fontWeight: '700', letterSpacing: -0.3 },
  notes: { fontSize: 15 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
  stat: { width: '33%' },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.lg },
  section: { gap: spacing.md },
  sectionTitle: { fontSize: 20, fontWeight: '700' },
  muscle: { gap: spacing.xs },
  muscleName: { fontSize: 16 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: { height: 12, borderRadius: 6 },
  share: { fontSize: 15, fontVariant: ['tabular-nums'] },
  toggle: { alignSelf: 'flex-start' },
  toggleText: { fontSize: 16, fontWeight: '600' },
  card: { borderRadius: radius.group, borderCurve: 'continuous', padding: spacing.md, gap: spacing.xs },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  badge: { fontSize: 13, fontWeight: '700', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 6 },
  exercise: { flex: 1, fontSize: 17, fontWeight: '600' },
});
