import { router } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { AccentPicker } from '@/components/accent-picker';
import { AccountRows, LeaveRows } from '@/components/account-rows';
import { FormCard, FormError, FormRow, FormSwitch, FormText } from '@/components/form';
import { GoalRows, ProteinRow } from '@/components/goal-rows';
import { LegalRows } from '@/components/legal';
import { Menu } from '@/components/menu';
import { usePaper } from '@/components/one/paper';
import { Page, PageHeading, PageScroll } from '@/components/page/page';
import { PlusCard } from '@/components/plus-card';
import { ReminderRows } from '@/components/reminder-rows';
import { RestDial, restTitle } from '@/components/rest-dial';
import { words } from '@/components/tabs/parts';
import { hour12 } from '@/components/time-sheet';
import { Unfold, VersionRow } from '@/components/version-row';
import { WorkoutViewPicker } from '@/components/workout-view-picker';
import { setUnit, updateSetting } from '@/db/settings';
import { exportCsv } from '@/db/transfer';
import type { Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import { useSettings } from '@/db/use-query';
import { startOfDay } from '@/lib/days';
import { askForExactAlarms, timerAlertsAllowed, useExactAlarmsAllowed } from '@/lib/exact-alarms';
import { turnOnHealthWrite } from '@/lib/health-write';
import { rate, shareApp, writeToUs } from '@/lib/links';
import { pickWorkoutFile } from '@/lib/pick-workout-file';
import { formatReminderTime, parseReminderTime } from '@/lib/reminder-times';
import { stepsSource } from '@/lib/steps';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';
import { prepareVoice, voiceAvailable } from '@/lib/voice-listen';
import { askToRemind, turnOnWaterReminders, useRemindersAllowed } from '@/lib/water-reminders';

export default function SettingsScreen() {
  const db = useDb();
  const paper = usePaper();
  const settings = useSettings();
  const steps = useSteps(startOfDay(useNow(true, 60_000)));
  const remindersAllowed = useRemindersAllowed();
  const alarmsAllowed = useExactAlarmsAllowed();
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const [restOpen, setRestOpen] = useState(false);
  const [healthFailed, setHealthFailed] = useState<string | null>(null);
  // Shown only on a phone that can hear offline.
  const [voiceShown, setVoiceShown] = useState(false);
  const [voiceFailed, setVoiceFailed] = useState<string | null>(null);
  const [trainerFound, setTrainerFound] = useState(false);
  useEffect(() => {
    voiceAvailable().then(setVoiceShown, () => {});
  }, []);
  if (!settings) return null;
  // Hidden behind the version while Coach isn't for everyone. Once on it's always there, and turned off it's there till this closes.
  const trainerShown = trainerFound || settings.trainer;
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
    else setVoiceFailed('Couldn’t turn on. Try again.');
  };

  return (
    <Page over leave="close" title="Settings">
      <PageScroll keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <PageHeading title="Settings" />
        <AccountRows />
        <PlusCard />

        <FormCard title="General">
          <FormText
            icon={{ ios: 'person.fill', android: 'person', filled: true }}
            label="Name"
            value={settings.name}
            onChange={(name) => updateSetting(db, 'name', name)}
          />
          <Menu
            fill
            title="Weight Unit"
            actions={(['kg', 'lb'] as Unit[]).map((unit) => ({
              title: unit,
              selected: settings.unit === unit,
              onPress: () => setUnit(db, unit),
            }))}>
            <FormRow icon={{ ios: 'scalemass.fill', android: 'weight', filled: true }} label="Weight Unit" value={settings.unit} />
          </Menu>
          <FormRow
            page
            icon={{ ios: 'timer', android: 'timer' }}
            label="Default Rest Timer"
            value={restTitle(settings.default_rest_seconds)}
            onPress={() => setRestOpen(true)}
          />
          {voiceShown && (
            <FormSwitch
              icon={{ ios: 'mic.fill', android: 'mic', filled: true }}
              label="Voice Logging"
              value={settings.voice_logging}
              onChange={voiceLogging}
            />
          )}
          {voiceFailed && <FormError text={voiceFailed} />}
          <FormRow
            page
            icon={{ ios: 'sparkles', android: 'auto_awesome', filled: true }}
            label="AI"
            value={settings.ai_allow ? 'Always Allowed' : 'Asks First'}
            onPress={() => router.push('/ai-settings')}
          />
        </FormCard>

        <FormCard title="Workout View">
          <View style={styles.views}>
            <WorkoutViewPicker
              value={settings.workout_view}
              onChange={(view) => updateSetting(db, 'workout_view', view)}
            />
          </View>
        </FormCard>

        <FormCard title="Goals">
          <GoalRows settings={settings} />
        </FormCard>

        <FormCard title="Reminders">
          <FormSwitch
            icon={{ ios: 'timer', android: 'timer', filled: true }}
            label="Rest Over"
            value={settings.rest_alerts && remindersAllowed !== false}
            onChange={async (on) => {
              await updateSetting(db, 'rest_alerts', on);
              if (on) await askToRemind(async () => void (await timerAlertsAllowed(true)));
            }}
          />
          <ReminderRows settings={settings} />
          {settings.protein_goal > 0 && (
            <ProteinRow
              icon={{ ios: 'fork.knife', android: 'restaurant' }}
              label="Protein Question"
              // Off as well while the system won't let it show: setting it asks again.
              value={asks && remindersAllowed !== false ? formatReminderTime(asks, hour12) : 'Off'}
              sets="time"
            />
          )}
          <FormSwitch
            icon={{ ios: 'drop.fill', android: 'water_drop', filled: true }}
            label="Water Reminders"
            // On only if they can show: with notifications refused it reads off, and turning it on asks again.
            value={settings.water_reminders && remindersAllowed !== false}
            onChange={(on) => (on ? turnOnWaterReminders(db) : updateSetting(db, 'water_reminders', false))}
          />
          {/* Only while the system has them off: without them a timer's end can sound late. It opens the system's switch. */}
          {alarmsAllowed === false && (
            <FormSwitch
              icon={{ ios: 'alarm.fill', android: 'alarm', filled: true }}
              label="Alarms & Reminders"
              value={false}
              onChange={askForExactAlarms}
            />
          )}
        </FormCard>

        <FormCard title="Accent Color">
          <View style={styles.colors}>
            <AccentPicker value={settings.accent} onChange={(id) => updateSetting(db, 'accent', id)} />
          </View>
        </FormCard>

        {/* Hidden only where there are no steps to connect. Until the system has said, it shows what was chosen here. */}
        {steps.access !== null && (
          <FormCard title={stepsSource}>
            <FormSwitch
              icon={{ ios: 'figure.walk', android: 'directions_walk' }}
              label="Read Steps"
              value={steps.access === 'connected' || (steps.access === undefined && settings.health_connected)}
              onChange={(on) => (on ? steps.connect() : steps.disconnect())}
            />
            {process.env.EXPO_OS !== 'web' && (
              <FormSwitch
                icon={{ ios: 'heart.fill', android: 'favorite', filled: true }}
                label="Save Workouts and Weight"
                value={settings.health_write}
                onChange={saveToHealth}
              />
            )}
            {healthFailed && <FormError text={healthFailed} />}
          </FormCard>
        )}

        <FormCard title="Data">
          <FormRow
            page
            icon={{ ios: 'square.and.arrow.down.fill', android: 'download' }}
            label="Import Workouts"
            onPress={pickImport}
          />
          <FormRow
            page
            icon={{ ios: 'square.and.arrow.up.fill', android: 'upload' }}
            label={exporting ? 'Exporting…' : 'Export CSV'}
            busy={exporting}
            disabled={exporting}
            onPress={exportAll}
          />
          {exportFailed && <FormError text="Couldn’t export" />}
        </FormCard>

        <FormCard
          title="About"
          foot={
            <Pressable
              accessibilityRole="link"
              onPress={() => Linking.openURL('https://creativecommons.org/licenses/by-sa/4.0/')}
              style={({ pressed }) => [styles.credit, pressed && styles.pressed]}>
              <Text style={[words.small, { color: paper.dim }]}>
                Body model adapted from Gymmetry, Z-Anatomy by Gauthier Kervyn and BodyParts3D, The Database Center for
                Life Science. CC BY-SA 4.0
              </Text>
            </Pressable>
          }>
          <FormRow
            role="link"
            icon={{ ios: 'envelope.fill', android: 'mail', filled: true }}
            label="Contact"
            onPress={writeToUs}
          />
          <FormRow
            role="link"
            icon={{ ios: 'star.fill', android: 'star', filled: true }}
            label="Rate Wellstead"
            onPress={rate}
          />
          <FormRow
            page
            icon={{ ios: 'paperplane.fill', android: 'send', filled: true }}
            label="Share Wellstead"
            onPress={shareApp}
          />
          <LegalRows />
          <VersionRow found={trainerShown} onFind={() => setTrainerFound(true)} />
          {trainerShown && (
            <Unfold there={!trainerFound}>
              <FormSwitch
                icon={{ ios: 'person.2.fill', android: 'group', filled: true }}
                label="I’m a Trainer"
                value={settings.trainer}
                onChange={(on) => {
                  setTrainerFound(true);
                  updateSetting(db, 'trainer', on);
                }}
              />
            </Unfold>
          )}
        </FormCard>

        <LeaveRows />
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
  views: { paddingTop: 16, paddingBottom: 18 },
  colors: { paddingHorizontal: 16, paddingVertical: 14 },
  credit: { marginTop: 12, marginHorizontal: 16 },
  pressed: { opacity: 0.55 },
});
