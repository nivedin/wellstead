import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';

const ease = Easing.bezier(0.23, 1, 0.32, 1);
/** How far their words follow the phone's text size: each has its place. */
const SCALE = 1.15;

const turns = (color: string) => ({ color, transitionProperty: 'color', transitionDuration: 200 }) as const;

type TrackProps<T> = {
  /** What's chosen: "Days a week". */
  label: string;
  options: readonly { value: T; title: string; said?: string }[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
};

/** A few things side by side to choose one of. A finger can go along them, and what's under the one chosen goes with it. */
export function Track<T extends string | number>({ label, options, value, onChange, style }: TrackProps<T>) {
  const paper = usePaper();
  const still = useReducedMotion();
  const [wide, setWide] = useState(0);
  const each = (wide - 2 * INSET) / options.length;
  const at = options.findIndex((option) => option.value === value);
  const place = useSharedValue(at);
  useEffect(() => {
    place.set(still ? at : withTiming(at, { duration: 260, easing: ease }));
  }, [at, still, place]);
  const under = useAnimatedStyle(() => ({ transform: [{ translateX: place.get() * each }] }));

  const choose = (i: number) => {
    const next = options[Math.min(options.length - 1, Math.max(0, i))].value;
    if (next === value) return;
    Haptics.selectionAsync();
    onChange(next);
  };
  const along = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-8, 8],
    failOffsetY: [-12, 12],
    onUpdate: (e) => choose(Math.floor((e.x - INSET) / each)),
  });
  return (
    <GestureDetector gesture={along}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        onLayout={(e) => setWide(e.nativeEvent.layout.width)}
        style={[styles.track, { backgroundColor: paper.track }, style]}>
        {wide > 0 && (
          <Animated.View
            style={[styles.under, { width: each, backgroundColor: paper.chosen, boxShadow: paper.chosenShadow }, under]}
          />
        )}
        {options.map(({ value: own, title, said }, i) => (
          <Pressable
            key={own}
            accessibilityRole="radio"
            accessibilityLabel={said ?? title}
            accessibilityState={{ checked: own === value }}
            onPress={() => choose(i)}
            style={({ pressed }) => [styles.option, pressed && own !== value && styles.pressed]}>
            <Animated.Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={SCALE}
              style={[words.text, words.strong, turns(own === value ? paper.ink : paper.dim)]}>
              {title}
            </Animated.Text>
          </Pressable>
        ))}
      </View>
    </GestureDetector>
  );
}

type PieceProps = {
  title: string;
  on: boolean;
  /** It's in the lifter's hands. */
  held: boolean;
  onPress: () => void;
};

/** Something there is to train with, or isn't: its name, lit while the lifter has it. */
export function Piece({ title, on, held, onPress }: PieceProps) {
  const paper = usePaper();
  const c = useColors();
  return (
    <PressScale
      scale={0.95}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={styles.piece}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.face,
          { backgroundColor: paper.chosen, boxShadow: paper.chosenShadow },
          { opacity: on ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 180 },
        ]}
      />
      <Animated.Text
        numberOfLines={1}
        maxFontSizeMultiplier={SCALE}
        style={[words.text, words.strong, turns(held ? c.accent : on ? paper.ink : paper.dim)]}>
        {title}
      </Animated.Text>
    </PressScale>
  );
}

const HIGH = 52;
const INSET = 4;
/** How high something there is to train with is. */
export const PIECE = 44;

const styles = StyleSheet.create({
  track: { height: HIGH, padding: INSET, borderRadius: HIGH / 2, borderCurve: 'continuous', flexDirection: 'row' },
  under: {
    position: 'absolute',
    left: INSET,
    top: INSET,
    bottom: INSET,
    borderRadius: HIGH / 2 - INSET,
    borderCurve: 'continuous',
  },
  option: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  pressed: { opacity: 0.55 },
  piece: { height: PIECE, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  face: { borderRadius: PIECE / 2, borderCurve: 'continuous' },
});
