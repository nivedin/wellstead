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

import { GrainyGradient } from '@/components/grainy-gradient';
import { PressScale } from '@/components/press-scale';
import { spacing } from '@/constants/theme';
import { formatDuration } from '@/lib/units';

type Props = {
  /** The workout in progress, if any. */
  active: { name: string; started_at: number } | null;
  now: number;
  onPress: () => void;
};

const RADIUS = 24;

/** Start Empty Workout, or the workout in progress with its clock. */
export function WorkoutHero({ active, now, onPress }: Props) {
  const pressed = useSharedValue(0);

  if (!active) {
    return (
      <Animated.View key="start" entering={FadeIn.duration(250)} exiting={FadeOut.duration(150)}>
        <PressScale onPress={onPress} pressed={pressed} scale={0.98} style={styles.hero}>
          <GrainyGradient pressed={pressed} />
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
        style={styles.hero}>
        <GrainyGradient pressed={pressed} />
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
        <RoundedRect x={0.75} y={0.75} width={width} height={height} r={RADIUS - 0.75} style="stroke" strokeWidth={1.5}>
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
  hero: {
    height: 168,
    borderRadius: RADIUS,
    borderCurve: 'continuous',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: spacing.lg,
    boxShadow: '0 12px 28px -14px rgba(60, 8, 24, 0.7)',
  },
  startTitle: { color: '#FFFFFF', fontSize: 26, fontWeight: '700', letterSpacing: -0.4 },
  resumeName: { color: 'rgba(255, 255, 255, 0.82)', fontSize: 15, fontWeight: '600' },
  resumeTime: { color: '#FFFFFF', fontSize: 40, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
