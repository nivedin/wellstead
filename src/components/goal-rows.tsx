import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { FormRow } from '@/components/form';
import { Menu, type MenuAction } from '@/components/menu';
import { updateSetting, type Settings } from '@/db/settings';
import { trainingGoals, type Db } from '@/db/types';
import { trainingGoalLabel } from '@/lib/labels';
import { fromDisplayWater, toDisplayWater, waterGoals, waterUnit } from '@/lib/units';
import { scheduleWaterReminders } from '@/lib/water-reminders';

export const stepGoals = [5000, 6000, 7000, 8000, 9000, 10000, 12000, 15000, 20000];

export const waterGoalTitle = (settings: Settings) =>
  `${toDisplayWater(settings.water_goal_ml, settings.unit).toLocaleString()} ${waterUnit(settings.unit)}`;

/** The water goals to pick from, wherever the goal is shown. */
export function waterGoalChoices(db: Db, settings: Settings): MenuAction[] {
  const water = waterUnit(settings.unit);
  return waterGoals[water].map((goal) => ({
    title: `${goal.toLocaleString()} ${water}`,
    selected: toDisplayWater(settings.water_goal_ml, settings.unit) === goal,
    onPress: async () => {
      await updateSetting(db, 'water_goal_ml', fromDisplayWater(goal, settings.unit));
      scheduleWaterReminders(db);
    },
  }));
}

/** The step goals to pick from, wherever the goal is shown. */
export const stepGoalChoices = (db: Db, settings: Settings): MenuAction[] =>
  stepGoals.map((goal) => ({
    title: goal.toLocaleString(),
    selected: settings.step_goal === goal,
    onPress: () => updateSetting(db, 'step_goal', goal),
  }));

/** What's trained for, and each day's goals, for Settings. */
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
        <FormRow label="Training" value={trainingGoalLabel[settings.training_goal]} />
      </Menu>
      <ProteinRow label="Protein" value={settings.protein_goal > 0 ? `${settings.protein_goal} g` : 'Off'} sets="goal" />
      <Menu fill title="Water Goal" actions={waterGoalChoices(db, settings)}>
        <FormRow label="Water" value={waterGoalTitle(settings)} />
      </Menu>
      <Menu fill title="Step Goal" actions={stepGoalChoices(db, settings)}>
        <FormRow label="Steps" value={settings.step_goal.toLocaleString()} />
      </Menu>
    </>
  );
}

/** A row that's set on protein's own page. */
export function ProteinRow({ label, value, sets }: { label: string; value: string; sets: 'goal' | 'time' }) {
  return <FormRow page label={label} value={value} onPress={() => router.push({ pathname: '/protein', params: { mode: sets } })} />;
}
