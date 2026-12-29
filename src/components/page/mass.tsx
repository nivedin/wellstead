import { StyleSheet, Text, useWindowDimensions, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';

import { Glides, useLanded } from '@/components/glide/glide';
import { usePaper } from '@/components/one/paper';
import { EDGE, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { heavyWidth } from '@/lib/system-font';
import { useCountUp } from '@/lib/use-count-up';

/** The number at its largest, and how much closer than the font has it its digits stand. */
const FIGURE = 120;
const TIGHT = 0.05;
/** The number stands this far from the left, as its first digit has some room of its own. */
export const LEFT = 16;
/** Between it and its unit, which has the far side. */
const APART = 12;
const UNIT = 22;
const GAIN = 17;

export type Reading = { figure: string; unit: string };
/** How it compares, lit where it's better. */
export type Gain = { text: string; better: boolean };

const figureWidth = (figure: string, size: number) => heavyWidth(figure, size) - figure.length * TIGHT * size;
/**
 * The size at which each of these has room for itself and what's beside it, so the number stays as large from one to
 * the next.
 */
function sizeFor(all: Reading[], gain: string, width: number): number {
  const room = width - LEFT - EDGE - APART;
  const under = heavyWidth(gain, GAIN);
  return all.reduce(
    (size, { figure, unit }) =>
      Math.min(size, ((room - Math.max(under, heavyWidth(unit, UNIT))) / figureWidth(figure, FIGURE)) * FIGURE),
    FIGURE,
  );
}

/** The number as it's written on a page so wide: how large, how high its line and its row are, and how far the one is over the other. */
export function massIn(readings: Reading[], gain: string, width: number) {
  const size = Math.round(sizeFor(readings, gain, width));
  // Its line is the font's own height, which both platforms place alike; the row has the number's.
  return { size, line: Math.round(size * 1.2), height: Math.round(size * 0.83), over: Math.round(size * 0.185) };
}

/** The number on its own. */
export const massText = (figure: string, { size, line }: { size: number; line: number }, color: ColorValue) => (
  <Text
    allowFontScaling={false}
    numberOfLines={1}
    style={[
      styles.figure,
      {
        fontSize: size,
        lineHeight: line,
        letterSpacing: -TIGHT * size,
        // iPhone takes the last digit's own room off as well, and cuts what's then outside.
        paddingRight: TIGHT * size,
        marginRight: -TIGHT * size,
        color,
      },
    ]}>
    {figure}
  </Text>
);

type Props = {
  shown: Reading;
  /** Everything the number comes to say. */
  readings?: Reading[];
  /** It goes up to this as it's first seen, each number on the way said so. */
  counted?: { to: number; say: (value: number) => string };
  /** Said under the unit. */
  gain?: Gain | null;
  style?: StyleProp<ViewStyle>;
};

/** The one number a page is about, across all of it, with its unit at the far side. */
export function Mass({ shown, readings = [shown], counted, gain, style }: Props) {
  const c = useColors();
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const its = massIn(readings, gain?.text ?? '', width);
  const value = useCountUp(counted?.to, useLanded());
  return (
    <View
      style={[styles.row, { height: its.height }, style]}
      accessible
      accessibilityLabel={[`${shown.figure} ${shown.unit}`, gain?.text].filter(Boolean).join(', ')}>
      <Glides as="total" style={{ marginTop: -its.over }}>
        {massText(counted && value !== undefined ? counted.say(value) : shown.figure, its, paper.ink)}
      </Glides>
      <View style={styles.unit}>
        <Text allowFontScaling={false} style={[styles.unitText, { color: paper.dim }]}>
          {shown.unit}
        </Text>
        {gain && (
          <Text
            allowFontScaling={false}
            style={[words.text, gain.better ? [words.strong, { color: c.accent }] : { color: paper.dim }]}>
            {gain.text}
          </Text>
        )}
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
