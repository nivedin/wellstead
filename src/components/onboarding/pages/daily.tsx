import { StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { dailyOf, FIGURE_LINE, STEPS, type Page } from '@/lib/onboarding/layout';

import { TEXT_SCALE } from '../leaf';
import { Round } from '../round';

export type Row = { name: string; figure: string; unit?: string; onStep: (way: 1 | -1) => void };

/** What a day comes to, a row for each: its number, and a step down or up. The strokes under it are drawn. */
export function Daily({ page, rows }: { page: Page; rows: readonly Row[] }) {
  const paper = usePaper();
  const { side } = page;
  const { tops, figure: size } = dailyOf(page, rows.length);
  return rows.map(({ name, figure, unit, onStep }, i) => (
    <View key={name} pointerEvents="box-none" style={[styles.row, { top: tops[i], left: side, right: side }]}>
      <View accessible accessibilityLabel={`${name}, ${figure} ${unit ?? ''}`} style={styles.says}>
        <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.name, { color: paper.dim }]}>
          {name}
        </Text>
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={[styles.figure, { fontSize: size, lineHeight: size * FIGURE_LINE, letterSpacing: -0.04 * size, color: paper.ink }]}>
          {figure}
          {unit && <Text style={[styles.unit, { color: paper.dim }]}>{` ${unit}`}</Text>}
        </Text>
      </View>
      <View style={styles.pair}>
        <Round size={STEPS.size} label={`${name === 'Steps' ? 'Fewer' : 'Less'} ${name.toLowerCase()}`} onStep={() => onStep(-1)} />
        <Round size={STEPS.size} more label={`More ${name.toLowerCase()}`} onStep={() => onStep(1)} />
      </View>
    </View>
  ));
}

const styles = StyleSheet.create({
  row: { position: 'absolute', flexDirection: 'row', alignItems: 'center' },
  says: { flex: 1 },
  name: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  figure: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  unit: { fontSize: 20, fontWeight: '400', letterSpacing: -0.2 },
  pair: { flexDirection: 'row', gap: STEPS.apart },
});
