import { Linking, StyleSheet, Text, View } from 'react-native';

import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { words } from '@/components/tabs/parts';
import { SHEET_SCALE } from '@/components/sheet';
import { TabSheet } from '@/components/tabs/tab-sheet';
import { useNightAccent } from '@/constants/theme';
import type { TrainingGoal, Unit } from '@/db/types';
import { trainingGoalLabel } from '@/lib/labels';
import { proteinSum } from '@/lib/protein';
import { toDisplayWeight } from '@/lib/units';

const studies = 'https://pubmed.ncbi.nlm.nih.gov/28698222/';
const advice = 'https://jissn.biomedcentral.com/articles/10.1186/s12970-017-0177-8';

type Props = {
  visible: boolean;
  onClose: () => void;
  goal: TrainingGoal;
  kg: number;
  cm: number | null;
  unit: Unit;
};

/** How a day's protein is worked out, and where that comes from. */
export function ProteinSum({ visible, onClose, goal, kg, cm, unit }: Props) {
  const paper = usePaper();
  // Its page is black by day too.
  const accent = useNightAccent();
  const { rate, over, counted, grams } = proteinSum(goal, kg, cm);
  const shown = (v: number, digits: number) => `${toDisplayWeight(v, unit).toFixed(digits)} ${unit}`;
  // In the person's own unit, so the lines multiply out to the day's.
  const each = unit === 'lb' ? (rate / toDisplayWeight(1, 'lb')).toFixed(2) : rate;
  const row = (label: string, value: string) => (
    <View accessible style={styles.row}>
      <Text maxFontSizeMultiplier={SHEET_SCALE} style={[words.text, styles.label, { color: paper.ink }]}>
        {label}
      </Text>
      <Text maxFontSizeMultiplier={SHEET_SCALE} style={[words.text, styles.value, { color: paper.dim }]}>
        {value}
      </Text>
    </View>
  );
  const link = (title: string, url: string) => (
    <Text accessibilityRole="link" onPress={() => Linking.openURL(url)} style={{ color: accent.text }}>
      {title}
    </Text>
  );
  return (
    <TabSheet
      visible={visible}
      onClose={onClose}
      title={`${grams} g a day`}
      footer={
        <View style={styles.footer}>
          <GoButton kind="done" title="Done" onPress={onClose} />
        </View>
      }>
      <View style={styles.sum}>
        {row(trainingGoalLabel[goal], `${each} g for each ${unit}`)}
        {row('Your weight', shown(kg, 1))}
        {over !== null && row('Counted', shown(counted, 0))}
        <Text maxFontSizeMultiplier={SHEET_SCALE} style={[styles.source, { color: paper.dim }]}>
          {over !== null && `Above ${shown(over, 0)}, at your height, only a quarter counts: extra fat doesn’t need as much protein. `}
          From {link('49 studies of people who lift', studies)} and the {link('sports nutrition society’s advice', advice)}.
        </Text>
        <Text maxFontSizeMultiplier={SHEET_SCALE} style={[styles.source, { color: paper.dim }]}>
          If you have kidney disease, ask your doctor first.
        </Text>
      </View>
    </TabSheet>
  );
}

const styles = StyleSheet.create({
  sum: { paddingTop: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 11 },
  label: { flexShrink: 1 },
  value: { flexShrink: 1, textAlign: 'right' },
  source: { fontSize: 15, lineHeight: 21, letterSpacing: -0.1, paddingVertical: 11 },
  footer: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8 },
});
