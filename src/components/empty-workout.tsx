import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, View, type ColorValue } from 'react-native';
import Animated from 'react-native-reanimated';

import { BodyFigure } from '@/components/body/body-figure';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { radius, spacing, useColors } from '@/constants/theme';
import { getRecommendedExercises } from '@/db/recommend';
import { useQuery } from '@/db/use-query';
import { addExercisesToWorkout } from '@/db/workouts';
import { pickExercises } from '@/lib/exercise-pick';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

/** Few enough that the page still reads as empty. */
const SHOWN = 3;

/**
 * A workout with nothing in it yet: the body, untrained, with the exercises the picker would
 * recommend first, each added in one tap, and Add Exercises for the rest.
 */
export function EmptyWorkout({ workoutId }: { workoutId: string }) {
  const db = useSQLiteContext();
  const c = useColors();
  return (
    <Animated.View exiting={fadeOut(160)} style={styles.empty}>
      <BodyFigure worked={[]} width={112} height={204} />
      <Picks workoutId={workoutId} surface={c.surface} text={c.text} />
      <Button
        title="Add Exercises"
        onPress={() => pickExercises((ids) => addExercisesToWorkout(db, workoutId, ids), { around: [] })}
        style={styles.browse}
      />
    </Animated.View>
  );
}

/** What the picker would recommend first for an empty workout, each added in one tap. */
export function Picks({ workoutId, surface, text }: { workoutId: string; surface: ColorValue; text: ColorValue }) {
  const db = useSQLiteContext();
  const c = useColors();
  // Only the library changes what's recommended while the workout is empty.
  const recommended = useQuery((db) => getRecommendedExercises(db, [], null, Date.now()), [], {
    tables: ['exercise'],
  });
  return (
    <View style={styles.picks}>
      {recommended?.slice(0, SHOWN).map((exercise) => (
        <Animated.View key={exercise.id} entering={fadeIn(200)}>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel={`Add ${exercise.name}`}
            hitSlop={{ top: 4, bottom: 4 }}
            scale={0.95}
            onPress={() => {
              Haptics.selectionAsync();
              addExercisesToWorkout(db, workoutId, [exercise.id]);
            }}
            style={[styles.pick, { backgroundColor: surface }]}>
            <Icon ios="plus" android="add" size={14} weight="bold" color={c.accent} />
            <Text style={[styles.pickName, { color: text }]} numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE}>
              {exercise.name}
            </Text>
          </PressScale>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, paddingHorizontal: spacing.md },
  picks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, minHeight: 40 },
  pick: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pickName: { fontSize: 15, fontWeight: '600' },
  browse: { alignSelf: 'stretch' },
});
