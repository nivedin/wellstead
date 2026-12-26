import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { useLines, words } from '@/components/tabs/parts';
import { PrintView } from '@/components/tabs/print';
import { TabSheet } from '@/components/tabs/tab-sheet';
import { updateSetting } from '@/db/settings';
import { choiceSetting } from '@/lib/today';
import { useChoices, type ChoiceRow } from '@/lib/use-up-next';

type Props = { visible: boolean; onClose: () => void; now: number; today: number };

/** Choose Another: a different workout for today, which Today, the widget and the watch then show until it's done. */
export function ChooseWorkout({ visible, onClose, now, today }: Props) {
  return (
    <TabSheet visible={visible} onClose={onClose} title={'Today\u2019s Workout'}>
      <Choices now={now} today={today} onChosen={onClose} />
    </TabSheet>
  );
}

/** Mounted only while the sheet is, so nothing is read for it until it opens. */
function Choices({ now, today, onChosen }: { now: number; today: number; onChosen: () => void }) {
  const db = useSQLiteContext();
  const choices = useChoices(now, today);
  if (!choices) return null;

  const choose = async (row: ChoiceRow) => {
    if (!row.selected) {
      Haptics.selectionAsync();
      await updateSetting(db, 'today_choice', row.choice === undefined ? '' : choiceSetting(row.choice));
    }
    onChosen();
  };

  return [...choices.workouts, choices.empty].map((row) => <Choice key={row.key} row={row} onPress={() => choose(row)} />);
}

const FIGURE = 51;

function Choice({ row, onPress }: { row: ChoiceRow; onPress: () => void }) {
  const paper = usePaper();
  const lines = useLines();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: row.selected }}
      accessibilityLabel={[row.name, row.detail].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <PrintView print={{ of: 'line', ...row.stance }} width={FIGURE} />
      <View style={styles.text}>
        <Text numberOfLines={lines} style={[words.text, words.strong, { color: paper.ink }]}>
          {row.name}
        </Text>
        {row.detail !== undefined && (
          <Text numberOfLines={lines} style={[words.text, { color: paper.dim }]}>
            {row.detail}
          </Text>
        )}
      </View>
      {row.selected && <Icon ios="checkmark" android="check" size={20} weight="bold" color={paper.ink} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 18 },
  pressed: { opacity: 0.55 },
  text: { flex: 1 },
});
