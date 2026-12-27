import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  clamp,
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { radius, useColors } from '@/constants/theme';

const THUMB = 56;
const PAD = 4;
/** Let go this close to the end and it goes the rest of the way; anywhere short of it, it slides back. */
const COMMIT = 0.92;
/** Steps of resistance felt along the way, firmer towards the end. */
const STEPS = 8;
const settle = { duration: 350, dampingRatio: 1 };
const NUDGE = 28;

function step(progress: number) {
  if (progress < 0.5) Haptics.selectionAsync();
  else Haptics.impactAsync(progress < 0.8 ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
}

const grab = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
const land = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);

/**
 * A confirmation for what can't be undone: the red thumb stretches into a pill as it's dragged, from
 * anywhere on the track, and the title turns white inside it. It fires only once the pill fills the
 * track, so no tap, double tap or stray touch can. Screen readers activate it directly.
 */
export function SlideToConfirm({ title, onConfirm }: { title: string; onConfirm: () => void }) {
  const c = useColors();
  const paper = usePaper();
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  // Infinite until laid out, so nothing can reach the end of a track not yet measured.
  const travel = useSharedValue(Infinity);
  const x = useSharedValue(0);
  const grabbedAt = useSharedValue(0);
  const dragged = useSharedValue(false);
  const passed = useSharedValue(0);
  const done = useSharedValue(false);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const finish = () => {
    'worklet';
    if (done.get()) return;
    done.set(true);
    scheduleOnRN(land);
    scale.set(
      withSequence(
        withTiming(1.03, { duration: 110 }),
        withTiming(1, { duration: 150 }, (finished) => {
          if (finished) scheduleOnRN(onConfirm);
        }),
      ),
    );
  };

  const pan = usePanGesture({
    hitSlop: 12,
    onBegin: () => {
      'worklet';
      if (done.get()) return;
      grabbedAt.set(x.get());
      dragged.set(false);
      scheduleOnRN(grab);
    },
    onUpdate: (e) => {
      'worklet';
      if (done.get()) return;
      dragged.set(true);
      const end = travel.get();
      const next = clamp(grabbedAt.get() + e.translationX, 0, end);
      x.set(next);
      const reached = Math.floor((next / end) * STEPS);
      if (reached !== passed.get() && next < end) {
        passed.set(reached);
        scheduleOnRN(step, reached / STEPS);
      }
    },
    onDeactivate: () => {
      'worklet';
      if (done.get()) return;
      passed.set(0);
      if (x.get() >= travel.get() * COMMIT) {
        x.set(withTiming(travel.get(), { duration: 90 }));
      } else if (reduceMotion) {
        // Back at the start without travelling there.
        x.set(0);
        opacity.set(0);
        opacity.set(withTiming(1, { duration: 160 }));
      } else {
        x.set(withSpring(0, settle));
      }
    },
    // A tap, which does nothing here, nudges the thumb along to show which way it goes.
    onFinalize: () => {
      'worklet';
      if (done.get() || dragged.get()) return;
      if (reduceMotion) {
        opacity.set(withSequence(withTiming(0.5, { duration: 100 }), withTiming(1, { duration: 160 })));
      } else {
        x.set(
          withSequence(withTiming(NUDGE, { duration: 140, easing: Easing.out(Easing.quad) }), withSpring(0, settle)),
        );
      }
    },
  });

  // Fires as the pill reaches the end, dragged there or carried.
  useAnimatedReaction(
    () => x.get() >= travel.get() - 0.5,
    (there) => {
      if (there) finish();
    },
  );

  const pillStyle = useAnimatedStyle(() => ({
    width: THUMB + x.get(),
    opacity: opacity.get(),
    transform: [{ scale: scale.get() }],
  }));
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={onConfirm}
        onLayout={(e) => {
          const measured = e.nativeEvent.layout.width;
          setWidth(measured);
          travel.set(measured - THUMB - PAD * 2);
        }}
        style={[styles.track, { backgroundColor: paper.quiet }]}>
        <Text maxFontSizeMultiplier={1.3} style={[styles.label, { color: c.destructive }]} numberOfLines={1}>
          {title}
        </Text>

        {width > 0 && (
          <Animated.View style={[styles.pill, { backgroundColor: paper.bad }, pillStyle]}>
            {/* The same title, white, laid exactly over the red one: the pill shows it as it passes. */}
            <View style={[styles.inside, { width }]}>
              <Text maxFontSizeMultiplier={1.3} style={[styles.label, { color: c.onAccent }]} numberOfLines={1}>
                {title}
              </Text>
            </View>
            {/* Opaque, the pill's own rounded end: the title passes behind it. */}
            <Animated.View style={[styles.icon, { backgroundColor: paper.bad }, iconStyle]}>
              <Icon ios="trash.fill" android="delete" size={20} color={c.onAccent} />
            </Animated.View>
          </Animated.View>
        )}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  track: {
    height: THUMB + PAD * 2,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  label: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.2,
    textAlign: 'center',
    paddingLeft: THUMB,
    paddingRight: PAD * 4,
  },
  pill: {
    position: 'absolute',
    left: PAD,
    top: PAD,
    height: THUMB,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    overflow: 'hidden',
    transformOrigin: 'left',
  },
  inside: { position: 'absolute', left: -PAD, top: -PAD, bottom: -PAD, justifyContent: 'center' },
  icon: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: THUMB,
    height: THUMB,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
