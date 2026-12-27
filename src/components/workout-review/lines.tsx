import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { withoutEquipment } from '@/lib/labels';
import { riseIn } from '@/lib/motion';
import { liftChange } from '@/lib/workout-review';
import type { ReviewedExercise } from '@/lib/workout-review-protocol';

const LINE = 48;

type Props = {
  exercises: ReviewedExercise[];
  /** How many have come in. */
  shown: number;
  /** The one being read, in full ink; null once all are. */
  on: number | null;
  height: number;
};

/** The workout as it's read, a line an exercise, each with what it did against last time. More than fit move up. */
export function Lines({ exercises, shown, on, height }: Props) {
  const paper = usePaper();
  const c = useColors();
  const still = useReducedMotion();
  const over = Math.max(0, shown - Math.floor(height / LINE));
  const up = useSharedValue(0);
  useEffect(() => {
    up.set(withTiming(-over * LINE, { duration: 260, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
  }, [over, up]);
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: up.get() }] }));
  return (
    <View style={{ height, overflow: 'hidden' }}>
      <Animated.View style={moved}>
        {exercises.slice(0, shown).map((e, i) => {
          const { text, better } = liftChange(e);
          const ink = on === null || on === i ? paper.ink : paper.dim;
          return (
            <Animated.View key={i} accessible entering={riseIn(10, still).duration(260)} style={styles.line}>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.name, { color: ink }]}>
                {withoutEquipment(e.name)}
              </Text>
              <Text maxFontSizeMultiplier={1.2} style={[styles.change, { color: better ? c.accent : paper.dim }]}>
                {text}
              </Text>
            </Animated.View>
          );
        })}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { height: LINE, flexDirection: 'row', alignItems: 'center', gap: 16 },
  name: { flex: 1, fontSize: 24, fontWeight: '600', letterSpacing: -0.3 },
  change: { fontSize: 24, fontWeight: '600', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
});
