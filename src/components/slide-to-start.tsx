import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  clamp,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from '@/components/icon';
import { radius, useColors } from '@/constants/theme';

const THUMB = 60;
const PAD = 6;
const HEIGHT = THUMB + PAD * 2;
const RING = 34;
const STROKE = 4;
/** The ring starts a little short of closed. */
const OPEN = 0.86;
const RIDGES = 12;
/** Released this far along, or flicked there, the thumb carries on to the end. */
const COMMIT = 0.7;
const FLICK = 0.15;
const settle = { duration: 400, dampingRatio: 1 };
/** It sits on the gradient: the track is a wash of white, and the trail behind the thumb a second one over it. */
const TRACK = 'rgba(255, 255, 255, 0.14)';
const LABEL = 'rgba(255, 255, 255, 0.7)';

/** Each ridge a little firmer than the last, so the slide builds to the end. */
function ridge(progress: number) {
  if (progress < 0.5) Haptics.selectionAsync();
  else Haptics.impactAsync(progress < 0.8 ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
}

const grab = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
const land = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

/**
 * Roll the ring along the ridges until it closes. `width` is the whole track. `progress` follows the
 * thumb from 0 to 1, for what answers it, as onboarding's lights press down with it.
 */
export function SlideToStart({
  width,
  onStart,
  progress,
}: {
  width: number;
  onStart: () => void;
  progress?: SharedValue<number>;
}) {
  const c = useColors();
  const travel = width - THUMB - PAD * 2;
  const x = useSharedValue(0);
  const grabbedAt = useSharedValue(0);
  const scale = useSharedValue(1);
  const passed = useSharedValue(0);
  const closed = useSharedValue(false);
  const started = useRef(false);

  // The slide and VoiceOver's activate both end here, so whatever it starts runs only once.
  const start = () => {
    if (started.current) return;
    started.current = true;
    onStart();
  };

  const close = () => {
    'worklet';
    if (closed.get()) return;
    closed.set(true);
    scheduleOnRN(land);
    scale.set(
      withSequence(
        withTiming(1.08, { duration: 120 }),
        withTiming(1, { duration: 160 }, (finished) => {
          if (finished) scheduleOnRN(start);
        }),
      ),
    );
  };

  const pan = usePanGesture({
    hitSlop: 12,
    onBegin: () => {
      'worklet';
      if (closed.get()) return;
      grabbedAt.set(x.get());
      scale.set(withTiming(0.96, { duration: 100 }));
      scheduleOnRN(grab);
    },
    onUpdate: (e) => {
      'worklet';
      if (closed.get()) return;
      const next = clamp(grabbedAt.get() + e.translationX, 0, travel);
      x.set(next);
      if (next >= travel) return;
      const reached = Math.floor((next / travel) * RIDGES);
      if (reached !== passed.get()) {
        passed.set(reached);
        scheduleOnRN(ridge, reached / RIDGES);
      }
    },
    onDeactivate: (e) => {
      'worklet';
      if (closed.get()) return;
      const carried = x.get() + e.velocityX * FLICK >= travel * COMMIT;
      x.set(withSpring(carried ? travel : 0, { ...settle, velocity: e.velocityX }));
      passed.set(0);
    },
    onFinalize: () => {
      'worklet';
      if (!closed.get()) scale.set(withTiming(1, { duration: 120 }));
    },
  });

  // It closes as the thumb gets to the end, dragged there or carried: not once a spring has come to rest.
  useAnimatedReaction(
    () => x.get() >= travel - 0.5,
    (there) => {
      if (there) close();
    },
  );

  const ringEnd = useDerivedValue(() => {
    const along = Math.min(x.get() / travel, 1);
    progress?.set(along);
    return OPEN + (1 - OPEN) * along;
  });
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { scale: scale.get() }],
  }));
  // Rolls like a wheel: one turn per circumference of thumb travelled.
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(x.get() / (Math.PI * RING)) * 360 - 90}deg` }],
  }));
  const checkStyle = useAnimatedStyle(() => ({ opacity: closed.get() ? withTiming(1, { duration: 120 }) : 0 }));
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() - travel }] }));
  const ridgesStyle = useAnimatedStyle(() => ({ transform: [{ translateX: travel - x.get() }] }));

  const circle = Skia.Path.Circle(RING / 2, RING / 2, (RING - STROKE) / 2);

  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel="Start"
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={start}
      style={[styles.track, { width, backgroundColor: TRACK }]}>
      <Text style={[styles.label, { color: LABEL }]}>Slide to start</Text>

      <Animated.View style={[styles.fill, { backgroundColor: TRACK }, fillStyle]}>
        <Animated.View style={[styles.ridges, ridgesStyle]}>
          {Array.from({ length: RIDGES }, (_, i) => (
            <View key={i} style={[styles.ridge, { backgroundColor: c.onAccent }]} />
          ))}
        </Animated.View>
      </Animated.View>

      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.thumb, { backgroundColor: c.onAccent }, thumbStyle]}>
          <Animated.View style={[styles.ring, ringStyle]}>
            <Canvas style={StyleSheet.absoluteFill}>
              <Path
                path={circle}
                style="stroke"
                strokeWidth={STROKE}
                strokeCap="round"
                color={c.accentFill}
                start={0}
                end={ringEnd}
              />
            </Canvas>
          </Animated.View>
          <Animated.View style={[styles.check, checkStyle]}>
            <Icon ios="checkmark" android="check" size={18} color={c.accentFill} />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: HEIGHT,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  label: { fontSize: 16, fontWeight: '600', textAlign: 'center', paddingLeft: THUMB },
  fill: { ...StyleSheet.absoluteFill, overflow: 'hidden', borderRadius: radius.pill, borderCurve: 'continuous' },
  ridges: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: THUMB / 2 + PAD,
  },
  ridge: { width: 2, height: 16, borderRadius: radius.pill, opacity: 0.35 },
  thumb: {
    position: 'absolute',
    left: PAD,
    width: THUMB,
    height: THUMB,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { width: RING, height: RING },
  check: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
