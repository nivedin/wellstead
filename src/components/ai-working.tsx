import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { spacing, useColors } from '@/constants/theme';
import { weekdayNames } from '@/lib/days';
import { fadeIn } from '@/lib/motion';

/** One pass along the week, Monday to Sunday. */
const PASS_MS = 2400;

/**
 * What shows while Claude works, for the 10 to 40 seconds a request takes: the title, what was asked,
 * and the week's days lighting in turn. With Reduce Motion the days stay still.
 */
export function AiWorking({ title, detail }: { title: string; detail?: string }) {
  const c = useColors();
  const still = useReducedMotion();
  const pass = useSharedValue(0);

  useEffect(() => {
    if (still) return;
    pass.value = withRepeat(withTiming(7, { duration: PASS_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(pass);
  }, [still, pass]);

  return (
    <Animated.View
      entering={fadeIn(250)}
      style={styles.fill}
      accessibilityRole="progressbar"
      accessibilityLabel={title}>
      <View style={styles.days}>
        {weekdayNames('narrow').map((day, i) => (
          <Day key={i} day={day} index={i} pass={pass} still={still} />
        ))}
      </View>
      <Text style={[styles.title, { color: c.text }]}>{title}</Text>
      {detail ? <Text style={[styles.detail, { color: c.textSecondary }]}>{detail}</Text> : null}
    </Animated.View>
  );
}

function Day({ day, index, pass, still }: { day: string; index: number; pass: SharedValue<number>; still: boolean }) {
  const c = useColors();
  const lit = useAnimatedStyle(() => {
    if (still) return { opacity: 0 };
    // Lit as the pass reaches this day, fading over the next two.
    const since = (pass.value - index + 7) % 7;
    return { opacity: interpolate(since, [0, 0.4, 2.4, 7], [0.15, 1, 0, 0], 'clamp') };
  });
  return (
    <View style={[styles.day, { backgroundColor: c.surface }]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dayLit, { backgroundColor: c.accent }, lit]} />
      <Text style={[styles.dayText, { color: c.textSecondary }]}>{day}</Text>
    </View>
  );
}

const DAY = 36;

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  days: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  day: {
    width: DAY,
    height: DAY,
    borderRadius: DAY / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  dayLit: { borderRadius: DAY / 2, opacity: 0 },
  dayText: { fontSize: 15, fontWeight: '600' },
  title: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  detail: { fontSize: 17, textAlign: 'center' },
});
