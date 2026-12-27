import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { GO } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { Undo } from '@/components/undo';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { heavyWidth } from '@/lib/system-font';

import { usePage } from './page';

const BIG = 76;

type BigProps = {
  figure: string;
  unit?: string;
  /** Said of it at the far side: a line in the page's text, and a smaller one under it. */
  children?: ReactNode;
  /** How wide all of it is, for a long number to be smaller. */
  width: number;
  /** The longest number that takes its place, which it's as large as. */
  longest?: string;
  /** Read as one with what's said of it. */
  label: string;
};
/** The number has this much of the width. */
const SHARE = 0.6;

/** The one large number of a part of a page. */
export function Big({ figure, unit, children, width, longest = figure, label }: BigProps) {
  const paper = usePaper();
  const wide = heavyWidth(longest, BIG);
  const size = Math.round(Math.min(BIG, (BIG * width * SHARE) / Math.max(1, wide)));
  // Its line is the font's own height, which both platforms place alike; the row has the number's.
  const high = Math.round(size * 1.2);
  return (
    <View accessible accessibilityLabel={label} style={styles.big}>
      <View style={styles.number}>
        <Text
          allowFontScaling={false}
          style={[
            styles.figure,
            {
              fontSize: size,
              lineHeight: high,
              marginVertical: -Math.round(size * 0.13),
              letterSpacing: -0.045 * size,
              color: paper.ink,
            },
          ]}>
          {figure}
        </Text>
        {unit !== undefined && (
          <Text allowFontScaling={false} style={[words.text, { color: paper.dim }]}>
            {unit}
          </Text>
        )}
      </View>
      <View style={styles.told}>{children}</View>
    </View>
  );
}

type FactProps = {
  /** What it reads: numbers, and `Quiet` for what's between them. */
  children: ReactNode;
  size?: 'large' | 'small';
};

/** A figure among others. */
export function Fact({ children, size = 'large' }: FactProps) {
  const paper = usePaper();
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      maxFontSizeMultiplier={HEADING_SCALE}
      style={[size === 'large' ? styles.fact : styles.lesser, { color: paper.ink }]}>
      {children}
    </Text>
  );
}

/** A unit, or a word, in a line of figures. */
export function Quiet({ children, small = false }: { children: ReactNode; small?: boolean }) {
  const paper = usePaper();
  return <Text style={[small ? styles.unitSmall : styles.unit, { color: paper.dim }]}>{children}</Text>;
}

type PicksProps<T extends string> = {
  /** What's chosen among them, aloud. */
  label: string;
  options: readonly { value: T; title: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Across all of the page. */
  spread?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** A few words to choose one of. */
export function Picks<T extends string>({ label, options, value, onChange, spread = false, style }: PicksProps<T>) {
  const paper = usePaper();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.picks, spread && styles.spread, style]}>
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: chosen }}
            onPress={() => {
              if (chosen) return;
              Haptics.selectionAsync();
              onChange(option.value);
            }}
            style={({ pressed }) => [styles.pick, pressed && !chosen && styles.pressed]}>
            <Text
              maxFontSizeMultiplier={MAX_TEXT_SCALE}
              style={[words.text, chosen && words.strong, { color: chosen ? paper.ink : paper.dim }]}>
              {option.title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Whether something is taken in among others, and which of them it was where they're taken in turn. */
export function Tick({ on, turn }: { on: boolean; turn?: number }) {
  const paper = usePaper();
  return (
    <View style={[styles.tick, on ? { backgroundColor: paper.ink } : { borderWidth: 1.5, borderColor: paper.off }]}>
      {on &&
        (turn === undefined ? (
          <Icon ios="checkmark" android="check" size={15} weight="bold" color={paper.page} />
        ) : (
          <Text allowFontScaling={false} style={[styles.turn, { color: paper.page }]}>
            {turn}
          </Text>
        ))}
    </View>
  );
}

/** What can be put back, over the main button at a page's foot, and as far again over that as what's there. */
export function UndoOver({ more = 0 }: { more?: number }) {
  const { rests } = usePage();
  return (
    <View pointerEvents="box-none" style={[styles.undo, { bottom: rests + GO + 12 + more }]}>
      <Undo />
    </View>
  );
}

const PICK = 10;

const styles = StyleSheet.create({
  undo: { position: 'absolute', left: EDGE, right: EDGE, alignItems: 'flex-end' },
  big: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  number: { flexDirection: 'row', alignItems: 'baseline', gap: 7, marginLeft: -3 },
  figure: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  told: { flexShrink: 1, alignItems: 'flex-end', paddingBottom: 6 },
  fact: { fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -1.1, fontVariant: ['tabular-nums'] },
  lesser: { fontSize: 28, lineHeight: 33, fontWeight: '700', letterSpacing: -0.9, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 17, fontWeight: '400', letterSpacing: -0.2 },
  unitSmall: { fontSize: 15, fontWeight: '400', letterSpacing: -0.1 },
  picks: { flexDirection: 'row', marginHorizontal: -PICK },
  spread: { justifyContent: 'space-between' },
  pick: { minHeight: 44, paddingHorizontal: PICK, justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  turn: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  tick: { width: 27, height: 27, borderRadius: 13.5, alignItems: 'center', justifyContent: 'center' },
});
