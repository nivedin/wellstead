import { Canvas, Group, RoundedRect, SweepGradient, vec } from '@shopify/react-native-skia';
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';

import { Halo } from '@/components/halo';
import { PressScale } from '@/components/press-scale';
import { spacing } from '@/constants/theme';
import { formatDuration } from '@/lib/units';

type Props = {
  /** The workout in progress, if any. */
  active: { name: string; started_at: number } | null;
  now: number;
  onPress: () => void;
};

const RESUME_RADIUS = 24;

/** Start Empty Workout, or the workout in progress with its clock. */
export function WorkoutHero({ active, now, onPress }: Props) {
  const pressed = useSharedValue(0);

  if (!active) {
    return (
      <Animated.View key="start" entering={FadeIn.duration(250)} exiting={FadeOut.duration(150)}>
        <PressScale onPress={onPress} pressed={pressed} style={styles.start}>
          <Halo pressed={pressed} />
          <Text style={styles.startTitle}>Start Empty Workout</Text>
        </PressScale>
      </Animated.View>
    );
  }

  return (
    <Animated.View key="resume" entering={FadeIn.duration(250)} exiting={FadeOut.duration(150)}>
      <PressScale
        onPress={onPress}
        pressed={pressed}
        scale={0.98}
        accessibilityLabel={`Resume ${active.name}`}
        style={styles.resume}>
        <Halo pressed={pressed} />
        <Beam />
        <Text style={styles.resumeName} numberOfLines={1}>
          {active.name}
        </Text>
        <Text style={styles.resumeTime}>{formatDuration((now - active.started_at) / 1000)}</Text>
      </PressScale>
    </Animated.View>
  );
}

/** A streak of light that circles the card's border: the workout is live. */
function Beam() {
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const size = useSharedValue({ width: 0, height: 0 });
  const angle = useSharedValue(0);

  const clock = useFrameCallback((frame) => {
    angle.set((angle.get() + ((frame.timeSincePreviousFrame ?? 16) / 1000) * 1.6) % (Math.PI * 2));
  }, false);

  useEffect(() => {
    clock.setActive(focused && !reduceMotion);
  }, [clock, focused, reduceMotion]);

  const width = useDerivedValue(() => size.get().width - 1.5);
  const height = useDerivedValue(() => size.get().height - 1.5);
  const center = useDerivedValue(() => vec(size.get().width / 2, size.get().height / 2));
  const transform = useDerivedValue(() => [{ rotate: angle.get() }]);
  const origin = center;

  if (reduceMotion) return null;

  return (
    <Canvas style={StyleSheet.absoluteFill} onSize={size} pointerEvents="none">
      <Group>
        <RoundedRect
          x={0.75}
          y={0.75}
          width={width}
          height={height}
          r={RESUME_RADIUS - 0.75}
          style="stroke"
          strokeWidth={1.5}>
          <SweepGradient
            c={center}
            origin={origin}
            transform={transform}
            colors={['#FFFFFF00', '#FFFFFF00', '#FFFFFF00', '#FFD9C7AA', '#FFFFFFFF', '#FFFFFF00']}
            positions={[0, 0.5, 0.78, 0.9, 0.95, 1]}
          />
        </RoundedRect>
      </Group>
    </Canvas>
  );
}

const styles = StyleSheet.create({
  start: {
    height: 64,
    borderRadius: 32,
    borderCurve: 'continuous',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 8px 24px -10px rgba(126, 24, 56, 0.55)',
  },
  startTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '600' },
  resume: {
    borderRadius: RESUME_RADIUS,
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    gap: 2,
    boxShadow: '0 10px 28px -12px rgba(126, 24, 56, 0.6)',
  },
  resumeName: { color: 'rgba(255, 255, 255, 0.82)', fontSize: 15, fontWeight: '600' },
  resumeTime: { color: '#FFFFFF', fontSize: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
