import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';
import { Easing, useSharedValue, withTiming } from 'react-native-reanimated';

import { radius } from '@/constants/theme';

type Props = {
  /** 0 to 1; anything past 1 shows a full ring. */
  progress: number;
  size: number;
  color: string;
  track: ColorValue;
  /** Centred inside the ring. */
  children?: ReactNode;
};

/** Progress toward a goal as a ring filling clockwise from the top. */
export function Ring({ progress, size, color, track, children }: Props) {
  const stroke = Math.round(size * 0.1);
  const end = useSharedValue(0);
  useEffect(() => {
    end.set(withTiming(Math.min(Math.max(progress, 0), 1), { duration: 600, easing: Easing.out(Easing.cubic) }));
  }, [progress, end]);

  const circle = Skia.Path.Circle(size / 2, size / 2, (size - stroke) / 2);

  return (
    <View style={{ width: size, height: size }}>
      <View style={[StyleSheet.absoluteFill, styles.track, { borderWidth: stroke, borderColor: track }]} />
      <Canvas style={[StyleSheet.absoluteFill, styles.fromTop]}>
        <Path path={circle} style="stroke" strokeWidth={stroke} strokeCap="round" color={color} start={0} end={end} />
      </Canvas>
      <View style={[StyleSheet.absoluteFill, styles.center]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { borderRadius: radius.pill },
  // Skia's circle starts at three o'clock.
  fromTop: { transform: [{ rotate: '-90deg' }] },
  center: { alignItems: 'center', justifyContent: 'center' },
});
