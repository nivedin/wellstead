import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import type { FieldKind, Key } from '@/lib/keypad';
import { fadeOut, riseIn } from '@/lib/motion';

import { usePaper } from './paper';

const KEYS: Key[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];

/** How tall the pad is, with the line over its keys. */
export const NOTE = 40;
const ROW = 54;
export const PAD = NOTE + ROW * 4;

/** The keys for the big number, straight on the page. `note` goes over them: the plates it takes. */
export function Pad({ kind, note, onKey }: { kind: FieldKind; note: ReactNode; onKey: (key: Key) => void }) {
  const still = useReducedMotion();
  return (
    <Animated.View entering={riseIn(26, still).duration(300)} exiting={fadeOut(140)} style={styles.pad}>
      <View style={styles.note}>{note}</View>
      <Keys kind={kind} row={ROW} onKey={onKey} />
    </Animated.View>
  );
}

/** Only the keys, in rows `row` high. */
export function Keys({ kind, row, onKey }: { kind: FieldKind; row: number; onKey: (key: Key) => void }) {
  return (
    <View style={styles.keys}>
      {KEYS.map((key) =>
        key === '.' && kind !== 'weight' ? (
          <View key={key} style={[styles.key, { height: row }]} />
        ) : (
          <PadKey key={key} value={key} row={row} onPress={() => onKey(key)} />
        ),
      )}
    </View>
  );
}

function PadKey({ value, row, onPress }: { value: Key; row: number; onPress: () => void }) {
  const paper = usePaper();
  const pressed = useSharedValue(0);
  const lit = useAnimatedStyle(() => ({ opacity: pressed.get(), transform: [{ scale: 0.8 + 0.2 * pressed.get() }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value === 'back' ? 'Delete' : value}
      onPressIn={() => pressed.set(withTiming(1, { duration: 40 }))}
      onPressOut={() => pressed.set(withTiming(0, { duration: 220 }))}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={[styles.key, { height: row }]}>
      <Animated.View style={[styles.lit, { height: row - 4, borderRadius: row / 2 - 2, backgroundColor: paper.press }, lit]} />
      {value === 'back' ? (
        <Icon ios="delete.left" android="backspace" size={26} color={paper.ink} />
      ) : (
        <Text allowFontScaling={false} style={[styles.digit, { color: paper.ink }]}>
          {value}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pad: { height: PAD },
  note: { height: NOTE, alignItems: 'center', justifyContent: 'center' },
  keys: { flexDirection: 'row', flexWrap: 'wrap' },
  key: { width: '33.33%', alignItems: 'center', justifyContent: 'center' },
  lit: { position: 'absolute', width: 84, borderCurve: 'continuous' },
  digit: { fontSize: 30, fontWeight: '600', letterSpacing: -0.6 },
});
