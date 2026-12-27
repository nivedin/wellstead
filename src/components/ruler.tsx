import * as Haptics from 'expo-haptics';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { landing, stretched } from '@/lib/ruler';

/** How far apart the marks are, and how high all of it is: a finger's worth over and under them. */
const GAP = 10;
const HIGH = 64;
const settle = Easing.bezier(0.23, 1, 0.32, 1);

export type Rule = {
  /** Where it stands, in steps, and between them while it moves. */
  at: SharedValue<number>;
  /** It's on its way to what was chosen some other way, so what it passes isn't told. */
  sent: SharedValue<boolean>;
};

/** A ruler's place, for it and for what else can move it. */
export function useRule(value: number, step: number): Rule {
  const at = useSharedValue(value / step);
  const sent = useSharedValue(false);
  return { at, sent };
}

/** Sends a ruler to a value that was chosen some other way. */
export function sendRule({ at, sent }: Rule, value: number, step: number, still: boolean) {
  sent.set(true);
  const there = () => {
    'worklet';
    sent.set(false);
  };
  at.set(withTiming(value / step, { duration: still ? 0 : 280, easing: settle }, there));
}

type Props = {
  rule: Rule;
  from: number;
  to: number;
  step: number;
  /** A longer mark every so many. */
  long: number;
  /** Told each step it comes to under a finger, or after a flick. */
  onChange: (value: number) => void;
  /** Its own surface, as hex: the marks go into it at the sides. */
  on: string;
  /** What's told aloud. */
  label: string;
  text: string;
  onNudge: (by: 1 | -1) => void;
};

/** A ruler that's slid under a mark to set a value. */
export function Ruler({ rule, from, to, step, long, onChange, on, label, text, onNudge }: Props) {
  const c = useColors();
  const paper = usePaper();
  const still = useReducedMotion();
  const { width } = useWindowDimensions();
  const middle = Math.round((width - 40) / 2);
  const { at, sent } = rule;
  const first = Math.round(from / step);
  const last = Math.round(to / step);
  const held = useSharedValue(0);
  const slid = useSharedValue(false);

  const tell = (count: number) => {
    // A long mark lands a little firmer than those between.
    if (count % long === 0) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    else Haptics.selectionAsync();
    onChange(count * step);
  };
  useAnimatedReaction(
    () => Math.min(last, Math.max(first, Math.round(at.get()))),
    (now, was) => {
      if (was !== null && now !== was && !sent.get()) scheduleOnRN(tell, now);
    },
  );

  const land = (speed: number) => {
    'worklet';
    if (sent.get()) return;
    const target = landing(at.get(), speed, first, last);
    const far = Math.abs(target - at.get());
    at.set(still ? target : withTiming(target, { duration: Math.min(620, 160 + far * 24), easing: settle }));
  };
  const pan = usePanGesture({
    activeOffsetX: [-3, 3],
    failOffsetY: [-14, 14],
    onBegin: () => {
      'worklet';
      // Caught on its way, it stops there.
      slid.set(false);
      if (!sent.get()) cancelAnimation(at);
    },
    onActivate: () => {
      'worklet';
      cancelAnimation(at);
      sent.set(false);
      slid.set(true);
      held.set(at.get());
    },
    onUpdate: (e) => {
      'worklet';
      at.set(stretched(held.get() - e.translationX / GAP, first, last));
    },
    onDeactivate: (e) => {
      'worklet';
      land(-e.velocityX / GAP);
    },
    onFinalize: () => {
      'worklet';
      if (!slid.get()) land(0);
    },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: -at.get() * GAP }] }));

  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onNudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        style={styles.ruler}>
        <Animated.View style={[styles.marks, { left: middle }, slide]}>
          {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((n) => (
            <View
              key={n}
              style={[
                styles.mark,
                n % long === 0 ? styles.long : styles.short,
                { left: n * GAP - 0.75, backgroundColor: paper.ink },
              ]}
            />
          ))}
        </Animated.View>
        {/* They're brightest in the middle, and gone at the sides. */}
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { experimental_backgroundImage: `linear-gradient(90deg, ${on}, ${on}00 50%, ${on})` },
          ]}
        />
        <View pointerEvents="none" style={[styles.now, { left: middle - 1.5, backgroundColor: c.accent }]} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  ruler: { height: HIGH, overflow: 'hidden' },
  marks: { position: 'absolute', top: 0, width: 1, height: HIGH },
  mark: { position: 'absolute', width: 1.5, borderRadius: 0.75 },
  long: { top: 21, height: 22, opacity: 0.7 },
  short: { top: 27, height: 16, opacity: 0.35 },
  now: { position: 'absolute', top: 13, width: 3, height: 38, borderRadius: 1.5 },
});
