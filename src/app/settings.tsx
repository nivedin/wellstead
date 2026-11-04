import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Platform, ScrollView, StyleSheet } from 'react-native';

import { Button } from '@/components/button';
import { FormGroup, FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { restChoices, restTitle } from '@/components/workout-exercise';
import { spacing, useColors } from '@/constants/theme';
import { getSettings, updateSetting } from '@/db/settings';
import type { Unit } from '@/db/types';
import { useQuery } from '@/db/use-query';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const settings = useQuery(getSettings, []);
  if (!settings) return null;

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
            onPress: () => updateSetting(db, 'unit', unit),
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
});
