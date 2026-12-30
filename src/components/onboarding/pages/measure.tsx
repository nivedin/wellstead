import { Canvas, Group, Picture, type SkPicture } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion, type SharedValue } from 'react-native-reanimated';

import { Keys } from '@/components/one/pad';
import { usePaper } from '@/components/one/paper';
import type { FieldKind, Key } from '@/lib/keypad';
import { fadeOut, riseIn } from '@/lib/motion';
import { KEYS, keysTop, type Page } from '@/lib/onboarding/layout';
import { wheels, type Spot } from '@/lib/onboarding/pieces';

import { Dial } from '../dial';
import { Said } from '../leaf';
import type { Running } from '../use-run';

/** Two units to choose from, beside the question. */
export function Units<T extends string>({ page, options, value, onChange }: { page: Page; options: readonly T[]; value: T; onChange: (value: T) => void }) {
  const paper = usePaper();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Unit" style={[styles.units, { top: page.ask - 8, right: page.side - 12 }]}>
      {options.map((option) => {
        const chosen = option === value;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={option}
            accessibilityState={{ checked: chosen }}
            onPress={() => {
              if (chosen) return;
              Haptics.selectionAsync();
              onChange(option);
            }}
            style={({ pressed }) => [styles.unit, { opacity: pressed ? 0.55 : 1 }]}>
            <Text allowFontScaling={false} style={[styles.name, chosen ? { color: paper.ink, fontWeight: '600' } : { color: 'rgba(255, 255, 255, 0.5)' }]}>
              {option}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The number, touched to type it. A screen reader has it from what's turned. */
export function Types({ page, onPress }: { page: Page; onPress: () => void }) {
  const { top, size } = page.figure;
  return <Pressable accessible={false} onPress={onPress} style={[styles.types, { top, left: page.side, width: size * 2.1, height: size }]} />;
}

/** The keys to type it with, over the button. */
export function Pad({ page, kind, onKey }: { page: Page; kind: FieldKind; onKey: (key: Key) => void }) {
  const still = useReducedMotion();
  return (
    <Animated.View
      entering={riseIn(26, still).duration(300)}
      exiting={fadeOut(140)}
      style={[styles.pad, { top: keysTop(page) - 24, paddingHorizontal: page.side }]}>
      <Keys kind={kind} row={KEYS.row} onKey={onKey} />
    </Animated.View>
  );
}

/** The numbers on the wheel stand on a strip of the page, so wide or so tall, that far from the wheel's middle. */
const ACROSS = { under: 146, tall: 40 };
const DOWN = { beside: 100, wide: 90, tall: 480 };

type Props = {
  page: Page;
  /** Where the wheel is while it's turned. */
  spot: Spot;
  dial: 'weight' | 'height';
  running: Running;
  typing: boolean;
  /** What it's on: "78.5 kg". */
  value: string;
  onTurn: () => void;
  onAdjust: (way: 1 | -1) => void;
  onType?: () => void;
  onKey?: (key: Key) => void;
};

/** A wheel of marks to turn: across for what they weigh, on its side for how tall they are. */
export function Measure({ page, spot, dial, running, typing, value, onTurn, onAdjust, onType, onKey }: Props) {
  const { width, figure, go } = page;
  const { k, x, y } = spot;
  const { r, step } = wheels[dial];
  const strip =
    dial === 'weight'
      ? { left: 0, width, top: y + ACROSS.under * k, height: ACROSS.tall * k }
      : { left: x + DOWN.beside * k, width: DOWN.wide * k, top: y - (DOWN.tall / 2) * k, height: DOWN.tall * k };
  return (
    <>
      <Marks {...strip} picture={running.marks[dial]} shown={!typing} />
      <Dial
        run={running.run}
        dial={dial}
        way={dial === 'weight' ? 'across' : 'down'}
        mark={r * step * k}
        at={{ left: 0, width, top: figure.foot, height: go - 12 - figure.foot }}
        enabled={!typing}
        label={dial === 'weight' ? 'Weight' : 'Height'}
        value={value}
        onTurn={onTurn}
        onAdjust={onAdjust}
        onType={onType}
      />
      {typing && <Said page={page}>{value}</Said>}
      {onType && !typing && <Types page={page} onPress={onType} />}
      {onKey && typing && <Pad page={page} kind="weight" onKey={onKey} />}
    </>
  );
}

/** What the wheel says, drawn where it is on the page. While its number's typed there's no room for it. */
function Marks({ picture, shown, left, top, width, height }: { picture: SharedValue<SkPicture>; shown: boolean; left: number; top: number; width: number; height: number }) {
  // On whole points, so its pixels are the screen's.
  const [x, y] = [Math.floor(left), Math.floor(top)];
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.marks,
        { left: x, top: y, width: Math.ceil(width) + 1, height: Math.ceil(height) + 1 },
        { opacity: shown ? 0.999 : 0.004, transitionProperty: 'opacity', transitionDuration: shown ? 260 : 120, transitionDelay: shown ? 420 : 0 },
      ]}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Group transform={[{ translateX: -x }, { translateY: -y }]}>
          <Picture picture={picture} />
        </Group>
      </Canvas>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  units: { position: 'absolute', flexDirection: 'row' },
  unit: { minWidth: 44, height: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 17, letterSpacing: -0.2 },
  types: { position: 'absolute' },
  pad: { position: 'absolute', left: 0, right: 0, paddingTop: 24, experimental_backgroundImage: 'linear-gradient(rgba(0, 0, 0, 0), #000000 16%)' },
  marks: { position: 'absolute', overflow: 'hidden' },
});
