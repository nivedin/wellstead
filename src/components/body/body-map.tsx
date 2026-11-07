import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { BodyView } from '@/components/body/body-view';
import { hex, spacing, useColors } from '@/constants/theme';
import { getMuscleLog } from '@/db/recommend';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { addDays, startOfDay } from '@/lib/days';
import { muscleLabel } from '@/lib/labels';
import { bodyMuscles, muscleProgress, weekDone, type BodyMuscle, type MuscleProgress } from '@/lib/muscle-progress';
import { useNow } from '@/lib/use-now';

const BODY_HEIGHT = 420;
/** Started on, a muscle shows clearly straight away, then deepens to the full accent at 100%. */
const FIRST_HEAT = 0.3;
const SELECTED_HEAT = 0.5;
const BACK_OF_BODY: BodyMuscle[] = ['back', 'triceps', 'hamstrings', 'glutes', 'calves'];

const percent = (share: number) => `${Math.round(share * 100)}%`;
const sets = (count: number) => String(Math.round(count * 10) / 10);

function lastTrained(hours: number) {
  if (hours === Infinity) return 'Not trained lately';
  if (hours < 24) return 'Today';
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

function heatOf({ done }: MuscleProgress) {
  return done === 0 ? 0 : FIRST_HEAT + (1 - FIRST_HEAT) * Math.min(1, done);
}

/** The week's training on a body that turns, with how far each muscle is from its target. */
export function BodyMap() {
  const c = useColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const settings = useQuery(getSettings, []);
  const log = useQuery((db) => getMuscleLog(db, addDays(today, -28)), [today]);
  const [selected, setSelected] = useState<BodyMuscle | null>(null);
  const [facing, setFacing] = useState<{ radians: number } | null>(null);

  const goal = settings?.training_goal;
  const progress = useMemo(() => (log && goal ? muscleProgress(log, goal, now) : []), [log, goal, now]);
  const look = useMemo(
    () => ({
      clay: scheme === 'dark' ? '#44444A' : '#B4B4BC',
      accent: c.accent as string,
      background: hex[scheme].background,
      lift: scheme === 'dark' ? 0.5 : 0.15,
    }),
    [scheme, c.accent],
  );
  const tints = useMemo(
    () =>
      progress.map((p) => ({
        heat: p.muscle === selected ? Math.max(heatOf(p), SELECTED_HEAT) : heatOf(p),
        faded: selected !== null && p.muscle !== selected,
      })),
    [progress, selected],
  );

  const shown = progress.find((p) => p.muscle === selected);
  const totalSets = progress.reduce((sum, p) => sum + p.sets, 0);
  const totalTarget = progress.reduce((sum, p) => sum + p.target, 0);

  const select = (muscle: BodyMuscle | null) => {
    if (muscle !== selected) Haptics.selectionAsync();
    setSelected(muscle);
  };

  const choose = (muscle: BodyMuscle) => {
    select(muscle === selected ? null : muscle);
    if (muscle !== selected) setFacing({ radians: BACK_OF_BODY.includes(muscle) ? Math.PI : 0 });
  };

  return (
    <View style={styles.map}>
      <BodyView
        look={look}
        muscles={tints}
        facing={facing}
        onPick={(id) => select(bodyMuscles[id - 1] ?? null)}
        style={styles.body}
      />

      <View>
        <View style={styles.headline}>
          <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
            {shown ? muscleLabel[shown.muscle] : 'This Week'}
          </Text>
          <Text style={[styles.percent, { color: c.accent }]}>{percent(shown ? shown.done : weekDone(progress))}</Text>
        </View>
        <Text style={[styles.detail, { color: c.textSecondary }]} numberOfLines={1}>
          {shown
            ? `${sets(shown.sets)} of ${shown.target} sets · ${shown.rested ? 'Rested' : 'Recovering'} · ${lastTrained(shown.hoursRested)}`
            : `${sets(totalSets)} of ${totalTarget} sets`}
        </Text>
      </View>

      <View style={styles.grid}>
        {progress.map((p) => (
          <Pressable
            key={p.muscle}
            accessibilityRole="button"
            accessibilityState={{ selected: p.muscle === selected }}
            accessibilityLabel={`${muscleLabel[p.muscle]}, ${percent(p.done)}`}
            onPress={() => choose(p.muscle)}
            style={({ pressed }) => [styles.muscle, { opacity: pressed ? 0.6 : 1 }]}>
            <View style={styles.muscleRow}>
              <Text
                style={[styles.muscleName, { color: p.muscle === selected ? c.accent : c.text }]}
                numberOfLines={1}>
                {muscleLabel[p.muscle]}
              </Text>
              <Text style={[styles.musclePercent, { color: c.textSecondary }]}>{percent(p.done)}</Text>
            </View>
            <View style={[styles.track, { backgroundColor: c.surface }]}>
              <View style={[styles.fill, { width: percent(Math.min(1, p.done)), backgroundColor: c.accent }]} />
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { gap: spacing.md },
  body: { height: BODY_HEIGHT },
  headline: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  title: { flexShrink: 1, fontSize: 20, fontWeight: '700' },
  percent: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  detail: { fontSize: 15, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg },
  muscle: { flexBasis: '45%', flexGrow: 1, minHeight: 44, justifyContent: 'center', gap: 6 },
  muscleRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  muscleName: { flexShrink: 1, fontSize: 15, fontWeight: '600' },
  musclePercent: { fontSize: 15, fontVariant: ['tabular-nums'] },
  track: { height: 3, borderRadius: 1.5, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 1.5 },
});
