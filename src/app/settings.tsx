import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { FormGroup, FormRow, FormSwitch } from '@/components/form';
import { ImportSheet } from '@/components/import-sheet';
import { Menu } from '@/components/menu';
import { restChoices, restTitle } from '@/components/workout-exercise';
import { spacing, useColors } from '@/constants/theme';
import { getSettings, updateSetting } from '@/db/settings';
import { exportCsv } from '@/db/transfer';
import type { Unit } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { fromDisplayWater, toDisplayWater, waterUnit } from '@/lib/units';
import { scheduleWaterReminders } from '@/lib/water-reminders';

const waterGoals = { ml: [1500, 2000, 2500, 3000, 3500, 4000], 'fl oz': [48, 64, 80, 96, 112, 128] };
const stepGoals = [5000, 6000, 7000, 8000, 9000, 10000, 12000, 15000, 20000];

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const settings = useQuery(getSettings, []);
  const [confirm, confirmSheet] = useConfirm();
  const [importText, setImportText] = useState<string | null>(null);
  if (!settings) return null;
  const water = waterUnit(settings.unit);

  const pickImport = async () => {
    const picked = await File.pickFileAsync({
      mimeTypes: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
    });
    if (picked.canceled) return;
    setImportText(await picked.result.text());
  };

  const exportAll = async () => {
    const file = new File(Paths.cache, 'dailygoals-workouts.csv');
    file.create({ overwrite: true });
    await file.write(await exportCsv(db));
    await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' });
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          title: 'Settings',
          // Android has a back arrow in the header; iOS sheets need an explicit Done.
          headerRight:
            Platform.OS === 'ios'
              ? () => <Button title="Done" size="small" onPress={() => router.back()} />
              : undefined,
        }}
      />
      <FormGroup>
        <Menu
          fill
          title="Weight Unit"
          actions={(['kg', 'lb'] as Unit[]).map((unit) => ({
            title: unit,
            selected: settings.unit === unit,
            onPress: async () => {
              await updateSetting(db, 'unit', unit);
              scheduleWaterReminders(db);
            },
          }))}>
          <FormRow label="Weight Unit" value={settings.unit} />
        </Menu>
        <Menu
          fill
          title="Default Rest Timer"
          actions={restChoices.map((s) => ({
            title: restTitle(s),
            selected: settings.default_rest_seconds === s,
            onPress: () => updateSetting(db, 'default_rest_seconds', s),
          }))}>
          <FormRow label="Default Rest Timer" value={restTitle(settings.default_rest_seconds)} separator />
        </Menu>
      </FormGroup>

      <FormGroup>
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
        <FormSwitch
          label="Water Reminders"
          value={settings.water_reminders}
          separator
          onChange={async (on) => {
            await updateSetting(db, 'water_reminders', on);
            scheduleWaterReminders(db, { ask: on });
          }}
        />
      </FormGroup>

      <FormGroup>
        <Pressable accessibilityRole="button" onPress={pickImport}>
          {({ pressed }) => (
            <View style={{ opacity: pressed ? 0.6 : 1 }}>
              <FormRow label="Import Workouts" />
            </View>
          )}
        </Pressable>
        <Pressable accessibilityRole="button" onPress={exportAll}>
          {({ pressed }) => (
            <View style={{ opacity: pressed ? 0.6 : 1 }}>
              <FormRow label="Export CSV" separator />
            </View>
          )}
        </Pressable>
      </FormGroup>

      <ImportSheet
        text={importText}
        unit={settings.unit}
        onClose={() => setImportText(null)}
        onUnreadable={async () => {
          setImportText(null);
          await confirm({
            title: 'This file isn’t a Hevy or Strong export.',
            action: 'OK',
            destructive: false,
            cancel: false,
          });
        }}
        onDone={async (imported) => {
          if (imported === 0) return;
          const go = await confirm({
            title: imported === 1 ? '1 workout imported' : `${imported} workouts imported`,
            action: 'View History',
            destructive: false,
            cancel: 'Done',
          });
          if (go) router.navigate({ pathname: '/train', params: { show: 'history' } });
        }}
      />
      {confirmSheet}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
});
