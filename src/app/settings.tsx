import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AccentPicker } from '@/components/accent-picker';
import { AccountRows, DeleteAccountRow } from '@/components/account-rows';
import { Button } from '@/components/button';
import { FormGroup, FormRow, FormSwitch, FormText } from '@/components/form';
import { GoalRows } from '@/components/goal-rows';
import { Menu } from '@/components/menu';
import { restChoices, restTitle } from '@/components/workout-exercise';
import { spacing, useColors } from '@/constants/theme';
import { getSettings, updateSetting } from '@/db/settings';
import { exportCsv } from '@/db/transfer';
import type { Unit } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { startOfDay } from '@/lib/days';
import { pickWorkoutFile } from '@/lib/pick-workout-file';
import { stepsSource } from '@/lib/steps';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';
import { scheduleWaterReminders } from '@/lib/water-reminders';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const settings = useQuery(getSettings, []);
  const steps = useSteps(startOfDay(useNow(true, 60_000)));
  if (!settings) return null;

  const pickImport = async () => {
    const picked = await pickWorkoutFile();
    if (picked) router.push({ pathname: '/import', params: picked });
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
      <AccountRows />

      <FormGroup>
        <FormText key={settings.name} label="Name" value={settings.name} onChange={(name) => updateSetting(db, 'name', name)} />
      </FormGroup>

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
        <GoalRows settings={settings} />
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
        <FormRow label="Accent Color" />
        <AccentPicker value={settings.accent} onChange={(id) => updateSetting(db, 'accent', id)} />
      </FormGroup>

      {steps.access != null && (
        <FormGroup>
          <FormSwitch
            label={stepsSource}
            value={steps.access === 'connected'}
            onChange={(on) => (on ? steps.connect() : steps.disconnect())}
          />
        </FormGroup>
      )}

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

      <DeleteAccountRow />

      <Pressable
        accessibilityRole="link"
        onPress={() => Linking.openURL('https://creativecommons.org/licenses/by-sa/4.0/')}>
        <Text style={[styles.credit, { color: c.textSecondary }]}>
          Body model adapted from Gymmetry, Z-Anatomy by Gauthier Kervyn and BodyParts3D, The Database Center for Life
          Science. CC BY-SA 4.0
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  credit: { fontSize: 13, paddingHorizontal: spacing.md },
});
