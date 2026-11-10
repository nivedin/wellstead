import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { LayoutAnimationConfig, useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { BodyFigure } from '@/components/body/body-figure';
import { useDurationSheet } from '@/components/duration-sheet';
import { Stat } from '@/components/stat';
import { spacing, useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import type { WorkoutDetail } from '@/db/workouts';
import { workedMuscles } from '@/lib/muscle-progress';
import { completedVolume } from '@/lib/training';
import { formatDuration, toDisplayWeight } from '@/lib/units';
import { useNow } from '@/lib/use-now';

/**
 * Pinned under the header: the clock, what's been lifted, and how many sets are done. On a finished
 * workout the time opens its duration, to correct one that was left running.
 */
export function WorkoutStats({ workout, unit }: { workout: WorkoutDetail; unit: Unit }) {
  const c = useColors();
  const live = workout.ended_at == null;
  // Its own clock, so the second tick redraws this strip and not every set on the page.
  const now = useNow(live);
  const sets = workout.exercises.flatMap((e) => e.sets);
  const done = sets.filter((s) => s.completed_at != null).length;
  const share = sets.length > 0 ? done / sets.length : 0;
  // Every working set, done or not: what the whole workout trains.
  const worked = workedMuscles(
    workout.exercises.map((e) => ({
      name: e.exercise.name,
      muscle: e.exercise.muscle,
      sets: e.sets.filter((s) => s.tag !== 'warmup').length,
    })),
  );
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: withTiming(share, { duration: 220 }) }] }));
  const duration = useDurationSheet(workout);
  const time = formatDuration(((workout.ended_at ?? now) - workout.started_at) / 1000);

  return (
    <View style={{ backgroundColor: c.background }}>
      <View style={[styles.track, { backgroundColor: c.separator }]}>
        <Animated.View style={[styles.fill, { backgroundColor: c.accentFill }, fill]} />
      </View>
      <LayoutAnimationConfig skipEntering>
        <View style={[styles.row, { borderBottomColor: c.separator }]}>
          {live ? (
            <Stat style={styles.stat} label="Time" value={time} color={c.accent} />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Duration, ${time}`}
              hitSlop={spacing.sm}
              onPress={duration.open}
              style={({ pressed }) => [styles.stat, { opacity: pressed ? 0.6 : 1 }]}>
              <Stat label="Time" value={time} color={c.accent} />
            </Pressable>
          )}
          <Stat
            rises
            style={styles.stat}
            label="Volume"
            value={`${Math.round(toDisplayWeight(completedVolume(sets), unit)).toLocaleString()} ${unit}`}
          />
          <Stat rises style={styles.stat} label="Sets" value={`${done}/${sets.length}`} />
          {worked.length > 0 && (
            <BodyFigure worked={worked} width={FIGURE_WIDTH} height={FIGURE_HEIGHT} style={styles.figure} />
          )}
        </View>
      </LayoutAnimationConfig>
      {!live && duration.sheet}
    </View>
  );
}

/** Tucked into the strip's padding, so it doesn't make the strip taller. */
const FIGURE_WIDTH = 26;
const FIGURE_HEIGHT = 52;

const styles = StyleSheet.create({
  track: { height: 3 },
  fill: { height: 3, transformOrigin: 'left' },
  row: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stat: { flex: 1 },
  figure: { alignSelf: 'center', marginVertical: -spacing.sm },
});
