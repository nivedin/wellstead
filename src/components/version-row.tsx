import { Canvas, Group, Path, Skia } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { FormFact } from '@/components/form';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { version } from '@/lib/links';

/** Which tap turns the icon into an egg, which cracks it, and which opens it. */
const EGG = 3;
const CRACK = 5;
const OPEN = 7;

const SIZE = 22;
/** Drawn on a 24-unit square. */
const shell = Skia.Path.MakeFromSVGString(
  'M12 2.2C8.3 2.2 4.9 8.4 4.9 14.2a7.1 7.4 0 0 0 14.2 0C19.1 8.4 15.7 2.2 12 2.2z',
)!;
const crack = Skia.Path.MakeFromSVGString('M3.5 13.2l3.3-2 2.6 2.7 2.6-3 2.6 3 2.6-2.7 3.3 2')!;

/** The version, which hides an egg: tapped seven times it opens. Until the third nothing says so. */
export function VersionRow({ found, onFind }: { found: boolean; onFind: () => void }) {
  const c = useColors();
  const paper = usePaper();
  const still = useReducedMotion();
  const [taps, setTaps] = useState(0);
  // Quick taps each go on from the one before, drawn or not.
  const count = useRef(0);
  const egg = useSharedValue(0);
  const tilt = useSharedValue(0);
  const icon = useAnimatedStyle(() => ({ opacity: 1 - egg.get() }));
  const turned = useDerivedValue(() => [{ scale: SIZE / 24 }, { rotate: tilt.get() }]);

  const fade = (to: number) => egg.set(withTiming(to, { duration: 150, reduceMotion: ReduceMotion.Never }));

  const tap = () => {
    if (found) return;
    const now = ++count.current;
    if (now > OPEN) return;
    if (now === OPEN) {
      fade(0);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onFind();
      return;
    }
    setTaps(now);
    if (now < EGG) return;
    Haptics.selectionAsync();
    fade(1);
    if (!still) {
      tilt.set(withSequence(withTiming(now % 2 ? 0.2 : -0.2, { duration: 60 }), withTiming(0, { duration: 160 })));
    }
  };

  return (
    <Pressable accessibilityLabel={`Version, ${version}`} onPress={tap}>
      <FormFact
        told="label"
        icon={
          <View style={styles.icon}>
            <Animated.View style={icon}>
              <Icon ios="info.circle.fill" android="info" filled size={20} color={paper.ink} />
            </Animated.View>
            {/* There from the first tap, so it's ready by the third. */}
            {taps > 0 && (
              <Canvas style={styles.egg}>
                <Group opacity={egg} transform={turned} origin={{ x: SIZE / 2, y: SIZE / 2 }}>
                  <Path path={shell} color={taps >= CRACK ? c.accent : paper.ink} />
                  {taps >= CRACK && (
                    <Path path={crack} style="stroke" strokeWidth={1.7} strokeJoin="round" color={paper.sheet} />
                  )}
                </Group>
              </Canvas>
            )}
          </View>
        }
        label="Version"
        value={version}
      />
    </Pressable>
  );
}

/** A row that opens under the one before it, or is `there` from the start. With Reduce Motion it only fades in. */
export function Unfold({ there, children }: { there: boolean; children: ReactNode }) {
  const still = useReducedMotion();
  const [plain] = useState(there);
  const tall = useSharedValue(0);
  const open = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ height: (still ? 1 : open.get()) * tall.get(), opacity: open.get() }));
  if (plain) return children;
  return (
    <Animated.View style={[styles.fold, style]}>
      <View
        style={styles.whole}
        onLayout={(e) => {
          tall.set(e.nativeEvent.layout.height);
          open.set(
            withTiming(1, { duration: 320, easing: Easing.bezier(0.23, 1, 0.32, 1), reduceMotion: ReduceMotion.Never }),
          );
        }}>
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  icon: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  egg: { position: 'absolute', width: SIZE, height: SIZE },
  fold: { overflow: 'hidden' },
  // Out of the layout, or it would be no taller than what it's in, which starts closed.
  whole: { position: 'absolute', top: 0, left: 0, right: 0 },
});
