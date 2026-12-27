import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { Tick } from '@/components/page/parts';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { PrintView } from '@/components/tabs/print';
import type { Exercise } from '@/db/types';
import { howOf, muscleLabel, withoutEquipment } from '@/lib/labels';

type Props = {
  exercise: Exercise;
  /** It's where it's going already. */
  added: boolean;
  /** Which of those chosen it is, from 1; 0 while it isn't, and none where a tap takes just the one. */
  turn?: number;
  onPress: () => void;
};

/** An exercise to choose: its name, what it's for, and who does it. */
export function ChooseRow({ exercise, added, turn, onPress }: Props) {
  const paper = usePaper();
  const under = [muscleLabel[exercise.muscle], howOf(exercise), ...(added ? ['Added'] : [])].join(' · ');
  return (
    <Pressable
      accessibilityRole={turn === undefined ? 'button' : 'checkbox'}
      accessibilityState={turn === undefined ? undefined : { checked: turn > 0 }}
      accessibilityLabel={[exercise.name, turn ? `number ${turn}` : null, added ? 'Added' : null]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <PrintView
        print={{ of: 'lifter', name: exercise.name, muscle: exercise.muscle }}
        width={LIFTER}
        style={[styles.lifter, turn !== undefined && styles.beside]}
      />
      <View style={[styles.said, turn !== undefined && styles.shorter]}>
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.name, { color: paper.ink }]}>
          {withoutEquipment(exercise.name)}
        </Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={HEADING_SCALE} style={[words.small, { color: paper.dim }]}>
          {under}
        </Text>
      </View>
      {turn !== undefined && <Tick on={turn > 0} turn={turn} />}
    </Pressable>
  );
}

/** One that isn't there yet, to be made under the name that was searched for. */
export function CreateRow({ name, onPress }: { name: string; onPress: () => void }) {
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text
        numberOfLines={2}
        maxFontSizeMultiplier={HEADING_SCALE}
        style={[styles.name, styles.said, { color: paper.ink }]}>
        {`Create “${name}”`}
      </Text>
      <View style={styles.plus}>
        <Icon ios="plus" android="add" size={22} weight="medium" color={paper.ink} />
      </View>
    </Pressable>
  );
}

const ROW = 84;
/** Who does it, in points: his picture is a little higher than the row. */
const LIFTER = 104;
const TICK = 27;

const styles = StyleSheet.create({
  row: { minHeight: ROW, paddingVertical: 12, paddingHorizontal: EDGE, flexDirection: 'row', alignItems: 'center' },
  pressed: { opacity: 0.55 },
  lifter: { position: 'absolute', right: EDGE - 8, top: -4 },
  beside: { right: EDGE + TICK + 11 },
  said: { flex: 1, gap: 2, marginRight: LIFTER },
  shorter: { marginRight: LIFTER + 12 },
  name: { fontSize: 19, lineHeight: 24, fontWeight: '700', letterSpacing: -0.4 },
  plus: { width: TICK, alignItems: 'center' },
});
