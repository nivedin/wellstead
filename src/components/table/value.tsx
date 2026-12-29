import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Glides } from '@/components/glide/glide';
import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import type { Exercise, SetValues, Unit } from '@/db/types';
import { entryText, type FieldKind } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';
import { useSeconds } from '@/lib/one/use-seconds';
import { typedText } from '@/lib/one/values';
import { spokenTime, spokenWeight } from '@/lib/one/words';
import { repsWord } from '@/lib/set-format';
import { ROW } from '@/lib/table/place';
import type { Typing } from '@/lib/table/words';
import { formatDuration } from '@/lib/units';

/** Values follow the text size only so far: a row is as high as it is. */
const MOST = 1.18;
/** How large a value is. */
const VALUE = 22;
const easing = Easing.bezier(0.23, 1, 0.32, 1);

/** What a cell shows: what's typed in it, or the set's own, or what it would log. */
export function shown(
  field: FieldKind,
  values: SetValues,
  unit: Unit,
  exercise: Pick<Exercise, 'kind' | 'equipment'>,
  typing: Typing | null,
): string {
  if (typing?.field === field)
    return entryText(field, typing.entry.text).replace('-', '−') || (field === 'time' ? '0:00' : '0');
  return typedText(field, values, unit, exercise).replace('-', '−') || '–';
}

export function spoken(field: FieldKind, values: SetValues, unit: Unit): string {
  if (field === 'time') return `Time, ${values.seconds == null ? 'none' : spokenTime(values.seconds)}`;
  if (field === 'weight') return `Weight, ${values.weight_kg == null ? 'none' : spokenWeight(values.weight_kg, unit)}`;
  return values.reps == null ? 'Reps, none' : `${values.reps} ${repsWord(values.reps)}`;
}

type ValueProps = {
  field: FieldKind;
  /** What it is on another page too: see `Glides`. */
  as?: string | null;
  text: string;
  spoken: string;
  color: string;
  /** When a count of it started, which it then shows in its place. */
  since?: number | null;
  /** The keys are typing it. */
  typing: Typing | null;
  onPress: () => void;
  /** How wide its column is. */
  style: StyleProp<ViewStyle>;
};

/** A number. While it's typed it's picked out till the first figure takes its place, then has a caret where the next goes. */
export function Value({ field, as = null, text, spoken, color, since = null, typing, onPress, style }: ValueProps) {
  const paper = usePaper();
  const c = useColors();
  const blank = typing?.entry.text === '';
  const picked = typing !== null && typing.entry.fresh && !blank;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ selected: typing !== null }}
      onPress={onPress}
      style={({ pressed }) => [styles.value, style, { opacity: pressed ? 0.5 : 1 }]}>
      <View>
        {picked && <View style={[styles.picked, { backgroundColor: `${c.accent}6B` }]} />}
        <Glides as={as}>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={MOST}
            style={[styles.figure, { color: blank ? paper.faint : color }]}>
            {since === null ? text : <Counting since={since} />}
          </Text>
        </Glides>
        {/* A time fills from the right, so its next figure always goes there. */}
        {typing && !picked && <Caret key={typing.entry.text} before={blank && field !== 'time'} />}
      </View>
    </Pressable>
  );
}

/** Round the number the keys are typing, `at` its column. It goes along from one of the set's to the next. */
export function Field({ at }: { at: { right: number; width: number } }) {
  const c = useColors();
  const paper = usePaper();
  return (
    <Animated.View
      entering={fadeIn(120)}
      exiting={fadeOut(120)}
      layout={LinearTransition.duration(180).easing(easing)}
      style={[styles.field, at, { backgroundColor: paper.quiet, borderColor: c.accent }]}
    />
  );
}

/** Where the next figure goes: lit again with every one typed. */
function Caret({ before }: { before: boolean }) {
  const c = useColors();
  const still = useReducedMotion();
  const lit = useSharedValue(1);
  useEffect(() => {
    if (still) return;
    const at = (value: number, after: number) => withDelay(after, withTiming(value, { duration: 0 }));
    lit.set(withRepeat(withSequence(at(0, 583), at(1, 477)), -1));
  }, [still, lit]);
  const style = useAnimatedStyle(() => ({ opacity: lit.get() }));
  return (
    <Animated.View
      style={[styles.caret, before ? styles.before : styles.after, { backgroundColor: c.accent }, style]}
    />
  );
}

const Counting = ({ since }: { since: number }) => formatDuration(useSeconds(since));

const styles = StyleSheet.create({
  value: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  figure: { fontSize: VALUE, lineHeight: 26, fontWeight: '700', letterSpacing: -0.03 * VALUE, fontVariant: ['tabular-nums'] },
  field: {
    position: 'absolute',
    top: (ROW - 34) / 2,
    height: 34,
    borderWidth: 1.75,
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  picked: { position: 'absolute', left: -4, right: -4, top: 0, bottom: 0, borderRadius: 5, borderCurve: 'continuous' },
  caret: { position: 'absolute', top: 2, bottom: 2, width: 2.5, borderRadius: 1.25 },
  // Never `left: '100%'`: that's measured in the column, and lands in the next one.
  after: { right: -3.5 },
  before: { left: -3.5 },
});
