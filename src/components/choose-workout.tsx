import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';

import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';
import { updateSetting } from '@/db/settings';
import { choiceSetting } from '@/lib/today';
import { useChoices, type ChoiceRow } from '@/lib/use-up-next';

type Props = { visible: boolean; onClose: () => void; now: number; today: number };

/** Choose Another: a different workout for today, which Today, the widget and the watch then show until it's done. */
export function ChooseWorkout({ visible, onClose, now, today }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Today's Workout">
      <Choices now={now} today={today} onChosen={onClose} />
    </Sheet>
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

  return (
    <>
      <SheetGroup>
        {choices.workouts.map((row, i) => (
          <SheetRow
            key={row.key}
            title={row.name}
            detail={row.detail}
            selected={row.selected}
            separator={i > 0}
            onPress={() => choose(row)}
          />
        ))}
      </SheetGroup>
      <SheetGroup>
        <SheetRow title={choices.empty.name} selected={choices.empty.selected} onPress={() => choose(choices.empty)} />
      </SheetGroup>
    </>
  );
}
