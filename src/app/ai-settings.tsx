import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { heartReads } from '@/components/ai-consent';
import { Button } from '@/components/button';
import { SwitchRow } from '@/components/switch-row';
import { spacing, useColors } from '@/constants/theme';
import { updateSetting } from '@/db/settings';
import { useSettings } from '@/db/use-query';
import { aiReads } from '@/lib/ai';

/** What Claude may read without asking, and whether that takes in heart rate. */
export default function AiSettingsScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const settings = useSettings();
  const insets = useSafeAreaInsets();
  if (!settings) return null;
  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, Platform.OS === 'android' && { paddingBottom: spacing.lg + insets.bottom }]}>
      <Stack.Screen
        options={{
          title: 'AI',
          headerRight:
            Platform.OS === 'ios'
              ? () => <Button title="Done" size="small" header onPress={() => router.back()} />
              : undefined,
        }}
      />
      <SwitchRow
        title="Always Allow"
        value={settings.ai_allow}
        onChange={(on) => updateSetting(db, 'ai_allow', on)}
      />
      <SwitchRow
        title="Heart Rate"
        detail={heartReads}
        value={settings.ai_heart}
        onChange={(on) => updateSetting(db, 'ai_heart', on)}
      />
      <Text style={[styles.reads, { color: c.textSecondary }]}>{aiReads}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingVertical: spacing.md },
  reads: { marginTop: spacing.md, fontSize: 17, lineHeight: 22 },
});
