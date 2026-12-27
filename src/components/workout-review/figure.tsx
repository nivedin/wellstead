import { Canvas, Group } from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Body } from '@/components/one/body';
import { usePaper } from '@/components/one/paper';
import { masks, sideOf, usePictures } from '@/components/one/pictures';
import { showing, useBeat } from '@/components/one/scene';
import { useAccentId } from '@/constants/theme';
import { STAGE } from '@/lib/one/camera';
import type { Figure as Side, Glow } from '@/lib/one/scenes';
import type { Shown } from '@/lib/workout-review';

/** Where each picture's top is on the stage it was made for, and how much smaller the whole body is drawn than its top half. */
const PLACES: Record<Side, { top: number; scale: number }> = {
  front: { top: 220, scale: 1 },
  back: { top: 212, scale: 1 },
  legs: { top: 234, scale: 0.66 },
  legsback: { top: 226, scale: 0.66 },
};

const TURN = { duration: 420, easing: Easing.bezier(0.23, 1, 0.32, 1), reduceMotion: ReduceMotion.Never };

type Props = {
  /** What it shows now. */
  shown: Shown;
  /** Every side it may come to show, each kept ready. */
  sides: Side[];
  width: number;
  height: number;
};

/** The body from the waist up, or whole for the legs, its muscles lit; it fades into the page at its foot. */
export function Figure({ shown, sides, width, height }: Props) {
  const paper = usePaper();
  const clear = `${paper.page}00`;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width, height }}>
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            experimental_backgroundImage: `radial-gradient(${width * 0.66}px ${height * 0.8}px at 50% 46%, ${paper.pool}, ${clear} 78%)`,
          },
        ]}
      />
      {[...new Set([shown.figure, ...sides])].sort().map((side) => (
        <Turned key={side} side={side} glow={side === shown.figure ? shown.glow : null} width={width} height={height} />
      ))}
      <View
        style={[
          StyleSheet.absoluteFill,
          { experimental_backgroundImage: `linear-gradient(${clear} 56%, ${paper.page}E6 90%, ${paper.page})` },
        ]}
      />
    </View>
  );
}

/** One side of the body: there while it has something to show, its muscles dimming and lighting again as that changes. */
function Turned({ side, glow, width, height }: { side: Side; glow: Glow | null; width: number; height: number }) {
  const { dark } = usePaper();
  const accent = useAccentId();
  const pictures = usePictures(sideOf(dark), [`${side}-0`, `${side}-1`]);
  const where = usePictures(masks, [0, 1, 2, 3].map((i) => `${side}-${i}`));
  const [lit, setLit] = useState<Glow | null>(glow);
  const first = useRef(true);
  const ready = pictures !== null && where !== null;
  const there = useSharedValue(0);
  const heat = useSharedValue(0);
  const key = glow?.join();
  const litKey = lit?.join();

  useEffect(() => {
    there.set(withTiming(ready && key !== undefined ? 1 : 0, TURN));
  }, [ready, key, there]);

  useEffect(() => {
    if (glow === null || key === litKey) return;
    // What it lights next isn't lit by halves: the muscles go dark, and the new ones come up.
    const next = () => setLit(glow);
    if (first.current && lit === null) next();
    else heat.set(withTiming(0, { duration: 130, reduceMotion: ReduceMotion.Never }, (done) => done && scheduleOnRN(next)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` and `litKey` are the glows themselves
  }, [key, litKey]);

  useEffect(() => {
    if (!ready || litKey === undefined) return;
    first.current = false;
    heat.set(withTiming(1, { duration: 320, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }));
  }, [ready, litKey, heat]);

  const beat = useBeat();
  const level = useDerivedValue(() => heat.get() + beat.get() * 0.0051);
  const fade = useAnimatedStyle(() => showing(there.get()));
  const { top, scale } = PLACES[side];
  const k = (height / 293) * scale;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, fade]}>
      <Canvas colorSpace="srgb" style={{ width, height }}>
        {pictures && where && lit && (
          <Group transform={[{ translateX: (width - STAGE.width * k) / 2 }, { translateY: 4 - top * k }, { scale: k }]}>
            <Body pictures={pictures} masks={where} glow={lit} heat={level} accent={accent} />
          </Group>
        )}
      </Canvas>
    </Animated.View>
  );
}
