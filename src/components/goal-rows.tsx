import { useSQLiteContext } from 'expo-sqlite';
import type { ReactElement } from 'react';

import { FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { updateSetting, type Settings } from '@/db/settings';
import { trainingGoals } from '@/db/types';
import { trainingGoalLabel } from '@/lib/labels';
import { fromDisplayWater, toDisplayWater, waterGoals, waterUnit } from '@/lib/units';
import { scheduleWaterReminders } from '@/lib/water-reminders';

export const stepGoals = [5000, 6000, 7000, 8000, 9000, 10000, 12000, 15000, 20000];

type GoalMenuProps = {
  settings: Settings;
  /** What opens the menu: a row in Settings, the goal under a ring. */
  children: ReactElement;
  fill?: boolean;
  hitSlop?: number;
};

export const waterGoalTitle = (settings: Settings) =>
  `${toDisplayWater(settings.water_goal_ml, settings.unit).toLocaleString()} ${waterUnit(settings.unit)}`;

/** The water goals to pick from, wherever the goal is shown. */
export function WaterGoalMenu({ settings, children, fill, hitSlop }: GoalMenuProps) {
  const db = useSQLiteContext();
  const water = waterUnit(settings.unit);
  return (
    <Menu
      fill={fill}
      hitSlop={hitSlop}
      title="Water Goal"
      label={`Water Goal, ${waterGoalTitle(settings)}`}
      actions={waterGoals[water].map((goal) => ({
        title: `${goal.toLocaleString()} ${water}`,
        selected: toDisplayWater(settings.water_goal_ml, settings.unit) === goal,
        onPress: async () => {
          await updateSetting(db, 'water_goal_ml', fromDisplayWater(goal, settings.unit));
          scheduleWaterReminders(db);
        },
      }))}>
      {children}
    </Menu>
  );
}

/** The step goals to pick from, wherever the goal is shown. */
export function StepGoalMenu({ settings, children, fill, hitSlop }: GoalMenuProps) {
  const db = useSQLiteContext();
  return (
    <Menu
      fill={fill}
      hitSlop={hitSlop}
      title="Step Goal"
      label={`Step Goal, ${settings.step_goal.toLocaleString()}`}
      actions={stepGoals.map((goal) => ({
        title: goal.toLocaleString(),
        selected: settings.step_goal === goal,
        onPress: () => updateSetting(db, 'step_goal', goal),
      }))}>
      {children}
    </Menu>
  );
}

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
  return (
    <>
      <WaterGoalMenu fill settings={settings}>
        <FormRow label="Water Goal" value={waterGoalTitle(settings)} separator={separator} />
      </WaterGoalMenu>
      <StepGoalMenu fill settings={settings}>
        <FormRow label="Step Goal" value={settings.step_goal.toLocaleString()} separator />
      </StepGoalMenu>
    </>
  );
}
