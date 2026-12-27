import type { ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { EDGE } from '@/components/tabs/parts';
import { heavyWidth } from '@/lib/system-font';
import { useCountUp } from '@/lib/use-count-up';

/** The number at its largest, and how much closer than the font has it its digits stand. */
const FIGURE = 120;
const TIGHT = 0.05;
/** The number stands this far from the left, as its first digit has some room of its own. */
const LEFT = 16;
/** Between it and its unit, which has the far side. */
const APART = 12;
const UNIT = 22;

export type Reading = { figure: string; unit: string };

const figureWidth = (figure: string, size: number) => heavyWidth(figure, size) - figure.length * TIGHT * size;
/** The size at which each of these has room for itself and its unit, so the number stays as large from one to the next. */
function sizeFor(all: Reading[], width: number): number {
  const room = width - LEFT - EDGE - APART;
  return all.reduce(
    (size, { figure, unit }) =>
      Math.min(size, ((room - heavyWidth(unit, UNIT)) / figureWidth(figure, FIGURE)) * FIGURE),
    FIGURE,
  );
}

type Props = {
  shown: Reading;
  /** Everything the number comes to say. */
  readings?: Reading[];
  /** It goes up to this as it's first seen, each number on the way said so. */
  counted?: { to: number; say: (value: number) => string };
  /** Said under the unit. */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** The one number a page is about, across all of it, with its unit at the far side. */
export function Mass({ shown, readings = [shown], counted, children, style }: Props) {
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const size = Math.round(sizeFor(readings, width));
  const value = useCountUp(counted?.to);
  // Its line is the font's own height, which both platforms place alike; the row has the number's.
  const high = Math.round(size * 1.2);
  return (
    <View
      style={[styles.row, { height: Math.round(size * 0.83) }, style]}
      accessible
      accessibilityLabel={`${shown.figure} ${shown.unit}`}>
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        style={[
          styles.figure,
          {
            fontSize: size,
            lineHeight: high,
            marginTop: -Math.round(size * 0.185),
            letterSpacing: -TIGHT * size,
            color: paper.ink,
          },
        ]}>
        {counted && value !== undefined ? counted.say(value) : shown.figure}
      </Text>
      <View style={styles.unit}>
        <Text allowFontScaling={false} style={[styles.unitText, { color: paper.dim }]}>
          {shown.unit}
        </Text>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingLeft: LEFT, paddingRight: EDGE, flexDirection: 'row', justifyContent: 'space-between' },
  figure: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  unit: { paddingTop: 6, alignItems: 'flex-end' },
  unitText: { fontSize: UNIT, lineHeight: 26, fontWeight: '600', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
});
