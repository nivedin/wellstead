import * as Haptics from 'expo-haptics';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

import { usePaper } from './one/paper';
import { PressScale } from './press-scale';

type PillProps = {
  title: string;
  selected: boolean;
  /** One of several that may all be chosen, rather than one of them. */
  many?: boolean;
  height?: number;
  /** As wide as it's high, for a single figure. */
  round?: boolean;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
};

/** A choice to tap: white when it's the one, as the main button is. */
export function Pill({ title, selected, many, height = 44, round, style, onPress }: PillProps) {
  const paper = usePaper();
  return (
    <PressScale
      scale={0.95}
      accessibilityRole={many ? 'checkbox' : 'radio'}
      accessibilityState={many ? { checked: selected } : { selected }}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={[
        styles.pill,
        { minHeight: height, borderRadius: height / 2, backgroundColor: paper.quiet },
        round && { width: height, paddingHorizontal: 0 },
        style,
      ]}>
      {selected && (
        <Animated.View
          entering={fadeIn(150)}
          exiting={fadeOut(120)}
          style={[StyleSheet.absoluteFill, { experimental_backgroundImage: paper.go }]}
        />
      )}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={round ? 1.2 : MAX_TEXT_SCALE}
        style={[styles.title, { color: selected ? paper.goInk : paper.ink }]}>
        {title}
      </Text>
    </PressScale>
  );
}

type Props<T extends string> = {
  options: { value: T; title: string }[];
  value: T;
  onChange: (value: T) => void;
  round?: boolean;
};

/** One of a few, side by side, on more lines when they need it. */
export function Pills<T extends string>({ options, value, onChange, round }: Props<T>) {
  return (
    <View accessibilityRole="radiogroup" style={styles.row}>
      {options.map((o) => (
        <Pill key={o.value} title={o.title} selected={o.value === value} round={round} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

export const pillRow = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;

const styles = StyleSheet.create({
  row: pillRow,
  pill: {
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingHorizontal: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
