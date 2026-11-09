import { useSQLiteContext } from 'expo-sqlite';

import { FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { updateSetting, type Settings } from '@/db/settings';
import { trainingGoals } from '@/db/types';
import { trainingGoalLabel } from '@/lib/labels';
import { fromDisplayWater, toDisplayWater, waterUnit } from '@/lib/units';
import { scheduleWaterReminders } from '@/lib/water-reminders';

const waterGoals = { ml: [1500, 2000, 2500, 3000, 3500, 4000], 'fl oz': [48, 64, 80, 96, 112, 128] };
const stepGoals = [5000, 6000, 7000, 8000, 9000, 10000, 12000, 15000, 20000];

/** The Training Goal, Water Goal and Step Goal rows, for Settings. */
export function GoalRows({ settings }: { settings: Settings }) {
  const db = useSQLiteContext();
  return (
    <>
      <Menu
        fill
        title="Training Goal"
        actions={trainingGoals.map((goal) => ({
          title: trainingGoalLabel[goal],
          selected: settings.training_goal === goal,
          onPress: () => updateSetting(db, 'training_goal', goal),
        }))}>
        <FormRow label="Training Goal" value={trainingGoalLabel[settings.training_goal]} />
      </Menu>
      <DailyGoalRows settings={settings} separator />
    </>
  );
}

/** The Water Goal and Step Goal rows. `separator` when a row sits above them. */
export function DailyGoalRows({ settings, separator = false }: { settings: Settings; separator?: boolean }) {
  const db = useSQLiteContext();
  const water = waterUnit(settings.unit);
  return (
    <>
      <Menu
        fill
        title="Water Goal"
        actions={waterGoals[water].map((goal) => ({
          title: `${goal.toLocaleString()} ${water}`,
          selected: toDisplayWater(settings.water_goal_ml, settings.unit) === goal,
          onPress: async () => {
            await updateSetting(db, 'water_goal_ml', fromDisplayWater(goal, settings.unit));
            scheduleWaterReminders(db);
          },
        }))}>
        <FormRow
          label="Water Goal"
          value={`${toDisplayWater(settings.water_goal_ml, settings.unit).toLocaleString()} ${water}`}
          separator={separator}
        />
      </Menu>
      <Menu
        fill
        title="Step Goal"
        actions={stepGoals.map((goal) => ({
          title: goal.toLocaleString(),
          selected: settings.step_goal === goal,
          onPress: () => updateSetting(db, 'step_goal', goal),
        }))}>
        <FormRow label="Step Goal" value={settings.step_goal.toLocaleString()} separator />
      </Menu>
    </>
  );
}
