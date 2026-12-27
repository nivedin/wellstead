import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text } from 'react-native';

import { AccentPicker } from '@/components/accent-picker';
import { AccountRows, DeleteAccountRow } from '@/components/account-rows';
import { FormError, FormGroup, FormRow, FormSwitch, FormText } from '@/components/form';
import { GoalRows, ProteinRow } from '@/components/goal-rows';
import { LegalRows } from '@/components/legal';
import { Menu } from '@/components/menu';
import { usePaper } from '@/components/one/paper';
import { Page, PageHeading, PageScroll } from '@/components/page/page';
import { PlusCard } from '@/components/plus-card';
import { RestDial, restTitle } from '@/components/rest-dial';
import { EDGE, words } from '@/components/tabs/parts';
import { hour12 } from '@/components/time-sheet';
import { WorkoutViewPicker } from '@/components/workout-view-picker';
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
  const paper = usePaper();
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
    <Page over leave="close" title="Settings">
      <PageScroll keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <PageHeading title="Settings" />
        <AccountRows />
        <PlusCard />

        <FormGroup style={styles.first}>
          <FormText label="Name" value={settings.name} onChange={(name) => updateSetting(db, 'name', name)} />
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
          <FormRow
            page
            label="Default Rest Timer"
            value={restTitle(settings.default_rest_seconds)}
            onPress={() => setRestOpen(true)}
          />
          {voiceShown && <FormSwitch label="Voice Logging" value={settings.voice_logging} onChange={voiceLogging} />}
          {voiceFailed && <FormError text={voiceFailed} />}
          <FormRow
            page
            label="AI"
            value={settings.ai_allow ? 'Always Allowed' : 'Asks First'}
            onPress={() => router.push('/ai-settings')}
          />
          {/* Only while the system has them off: without them a timer's end can sound late. It opens the system's switch. */}
          {alarmsAllowed === false && <FormSwitch label="Alarms & Reminders" value={false} onChange={askForExactAlarms} />}
        </FormGroup>

        <FormGroup title="Workout View">
          <WorkoutViewPicker value={settings.workout_view} onChange={(view) => updateSetting(db, 'workout_view', view)} />
        </FormGroup>

        <FormGroup title="Goals">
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
            onChange={async (on) => {
              if (on) return turnOnWaterReminders(db);
              await updateSetting(db, 'water_reminders', false);
              scheduleWaterReminders(db);
            }}
          />
        </FormGroup>

        <FormGroup title="Accent Color">
          <AccentPicker value={settings.accent} onChange={(id) => updateSetting(db, 'accent', id)} />
        </FormGroup>

        {/* Hidden only where there are no steps to connect. Until the system has said, it shows what was chosen here. */}
        {steps.access !== null && (
          <FormGroup title={stepsSource}>
            <FormSwitch
              label="Read Steps"
              value={steps.access === 'connected' || (steps.access === undefined && settings.health_connected)}
              onChange={(on) => (on ? steps.connect() : steps.disconnect())}
            />
            {process.env.EXPO_OS !== 'web' && (
              <FormSwitch label="Save Workouts and Weight" value={settings.health_write} onChange={saveToHealth} />
            )}
            {healthFailed && <FormError text={healthFailed} />}
          </FormGroup>
        )}

        <FormGroup title="Data">
          <FormRow page label="Import Workouts" onPress={pickImport} />
          <FormRow
            page
            label={exporting ? 'Exporting…' : 'Export CSV'}
            busy={exporting}
            disabled={exporting}
            onPress={exportAll}
          />
          {exportFailed && <FormError text="Couldn’t export" />}
          <LegalRows />
        </FormGroup>

        <DeleteAccountRow />

        <Pressable
          accessibilityRole="link"
          onPress={() => Linking.openURL('https://creativecommons.org/licenses/by-sa/4.0/')}
          style={({ pressed }) => [styles.credit, pressed && styles.pressed]}>
          <Text style={[words.small, { color: paper.dim }]}>
            Body model adapted from Gymmetry, Z-Anatomy by Gauthier Kervyn and BodyParts3D, The Database Center for Life
            Science. CC BY-SA 4.0
          </Text>
        </Pressable>
      </PageScroll>
      <RestDial
        visible={restOpen}
        onClose={() => setRestOpen(false)}
        title="Default Rest Timer"
        seconds={settings.default_rest_seconds}
        action="Done"
        onDone={(seconds) => updateSetting(db, 'default_rest_seconds', seconds)}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: 30 },
  credit: { marginTop: 24, paddingHorizontal: EDGE },
  pressed: { opacity: 0.55 },
});
