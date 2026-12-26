import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccentPicker } from '@/components/accent-picker';
import { AccountRows, DeleteAccountRow } from '@/components/account-rows';
import { Button } from '@/components/button';
import { FormError, FormGroup, FormRow, FormSwitch, FormText } from '@/components/form';
import { GoalRows, ProteinRow } from '@/components/goal-rows';
import { LegalRows } from '@/components/legal';
import { Menu } from '@/components/menu';
import { PlusCard } from '@/components/plus-card';
import { RestDial, restTitle } from '@/components/rest-dial';
import { hour12 } from '@/components/time-sheet';
import { WorkoutViewPicker } from '@/components/workout-view-picker';
import { spacing, useColors } from '@/constants/theme';
import { setUnit, updateSetting } from '@/db/settings';
import { exportCsv } from '@/db/transfer';
import type { Unit } from '@/db/types';
import { useSettings } from '@/db/use-query';
import { startOfDay } from '@/lib/days';
import { askForExactAlarms, useExactAlarmsAllowed } from '@/lib/exact-alarms';
import { turnOnHealthWrite } from '@/lib/health-write';
import { pickWorkoutFile } from '@/lib/pick-workout-file';
import { formatReminderTime, parseReminderTime } from '@/lib/reminder-times';
import { stepsSource } from '@/lib/steps';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';
import { prepareVoice, voiceAvailable } from '@/lib/voice-listen';
import { scheduleWaterReminders, turnOnWaterReminders, useRemindersAllowed } from '@/lib/water-reminders';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const settings = useSettings();
  const steps = useSteps(startOfDay(useNow(true, 60_000)));
  const remindersAllowed = useRemindersAllowed(db);
  const alarmsAllowed = useExactAlarmsAllowed();
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const [restOpen, setRestOpen] = useState(false);
  const [healthFailed, setHealthFailed] = useState<string | null>(null);
  // Shown only on a phone that can hear offline.
  const [voiceShown, setVoiceShown] = useState(false);
  const [voiceFailed, setVoiceFailed] = useState<string | null>(null);
  useEffect(() => {
    voiceAvailable().then(setVoiceShown, () => {});
  }, []);
  const insets = useSafeAreaInsets();
  if (!settings) return null;
  const asks = parseReminderTime(settings.protein_reminder);

  const pickImport = async () => {
    const picked = await pickWorkoutFile();
    if (picked) router.push({ pathname: '/import', params: picked });
  };

  const exportAll = async () => {
    setExportFailed(false);
    setExporting(true);
    try {
      const file = new File(Paths.cache, 'wellstead-workouts.csv');
      file.create({ overwrite: true });
      await file.write(await exportCsv(db));
      setExporting(false);
      await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' });
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  };

  // Turning it on asks Health Connect or Apple Health for what it needs, and it stays off if that's refused.
  const saveToHealth = async (on: boolean) => {
    setHealthFailed(null);
    try {
      if (!on) return await updateSetting(db, 'health_write', false);
      // Refused once, Apple Health never asks again: it can only be allowed in the Health app.
      if ((await turnOnHealthWrite(db)) === 'denied') setHealthFailed('Allow Wellstead in Health › Profile › Apps.');
    } catch {
      setHealthFailed('Couldn’t turn on. Try again.');
    }
  };

  // Turning it on asks for the microphone and gets the speech model; it stays off without them.
  const voiceLogging = async (on: boolean) => {
    setVoiceFailed(null);
    if (!on) return updateSetting(db, 'voice_logging', false);
    const ready = await prepareVoice().catch(() => false);
    if (ready === 'denied') setVoiceFailed('Allow the microphone for Wellstead in Settings.');
    else if (ready) await updateSetting(db, 'voice_logging', true);
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      // iOS keeps the end of the page clear of the home indicator itself.
      contentContainerStyle={[styles.content, Platform.OS === 'android' && { paddingBottom: spacing.md + insets.bottom }]}>
      <Stack.Screen
        options={{
          title: 'Settings',
          // Android has a back arrow in the header; iOS sheets need an explicit Done.
          headerRight:
            Platform.OS === 'ios'
              ? () => <Button title="Done" size="small" header onPress={() => router.back()} />
              : undefined,
        }}
      />
      <AccountRows />
      <PlusCard />

      <FormGroup>
        <FormText label="Name" value={settings.name} onChange={(name) => updateSetting(db, 'name', name)} />
      </FormGroup>

      <FormGroup>
        <Menu
          fill
          title="Weight Unit"
          actions={(['kg', 'lb'] as Unit[]).map((unit) => ({
            title: unit,
            selected: settings.unit === unit,
            onPress: async () => {
              await setUnit(db, unit);
              scheduleWaterReminders(db);
            },
          }))}>
          <FormRow label="Weight Unit" value={settings.unit} />
        </Menu>
        <Pressable
          accessibilityRole="button"
          onPress={() => setRestOpen(true)}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <FormRow label="Default Rest Timer" value={restTitle(settings.default_rest_seconds)} separator />
        </Pressable>
        <RestDial
          visible={restOpen}
          onClose={() => setRestOpen(false)}
          title="Default Rest Timer"
          seconds={settings.default_rest_seconds}
          action="Done"
          onDone={(seconds) => updateSetting(db, 'default_rest_seconds', seconds)}
        />
        {voiceShown && (
          <FormSwitch label="Voice Logging" value={settings.voice_logging} separator onChange={voiceLogging} />
        )}
        {voiceFailed && <FormError text={voiceFailed} />}
        {/* Only while the system has them off: without them a timer's end can sound late. It opens the system's switch. */}
        {alarmsAllowed === false && (
          <FormSwitch label="Alarms & Reminders" value={false} separator onChange={askForExactAlarms} />
        )}
      </FormGroup>

      <FormGroup>
        <FormRow label="Workout View" />
        <WorkoutViewPicker
          value={settings.workout_view}
          onChange={(view) => updateSetting(db, 'workout_view', view)}
        />
      </FormGroup>

      <FormGroup>
        <GoalRows settings={settings} />
        {settings.protein_goal > 0 && (
          <ProteinRow
            label="Protein Question"
            // Off as well while the system won't let it show: setting it asks again.
            value={asks && remindersAllowed !== false ? formatReminderTime(asks, hour12) : 'Off'}
            sets="time"
          />
        )}
        <FormSwitch
          label="Water Reminders"
          // On only if they can show: with notifications refused it reads off, and turning it on asks again.
          value={settings.water_reminders && remindersAllowed !== false}
          separator
          onChange={async (on) => {
            if (on) return turnOnWaterReminders(db);
            await updateSetting(db, 'water_reminders', false);
            scheduleWaterReminders(db);
          }}
        />
      </FormGroup>

      <FormGroup>
        <FormRow label="Accent Color" />
        <AccentPicker value={settings.accent} onChange={(id) => updateSetting(db, 'accent', id)} />
      </FormGroup>

      {/* Hidden only where there are no steps to connect. Until the system has said, it shows what was chosen here. */}
      {steps.access !== null && (
        <FormGroup>
          <FormSwitch
            label={stepsSource}
            value={steps.access === 'connected' || (steps.access === undefined && settings.health_connected)}
            onChange={(on) => (on ? steps.connect() : steps.disconnect())}
          />
          {/* Health Connect on Android, Apple Health on iOS: the steps source above names which. */}
          {process.env.EXPO_OS !== 'web' && (
            <FormSwitch
              label="Save Workouts and Weight"
              value={settings.health_write}
              separator
              onChange={saveToHealth}
            />
          )}
          {healthFailed && <FormError text={healthFailed} />}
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
        <Pressable accessibilityRole="button" disabled={exporting} onPress={exportAll}>
          {({ pressed }) => (
            <View style={{ opacity: pressed ? 0.6 : 1 }}>
              <FormRow label={exporting ? 'Exporting…' : 'Export CSV'} busy={exporting} separator />
            </View>
          )}
        </Pressable>
        {exportFailed && <FormError text="Couldn’t export" />}
      </FormGroup>

      <LegalRows />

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
