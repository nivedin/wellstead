import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router, Stack, usePreventRemove } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { FormGroup, FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { RestDial, restTitle } from '@/components/rest-dial';
import { Ring } from '@/components/ring';
import { hex, spacing, useColors } from '@/constants/theme';
import { updateSetting } from '@/db/settings';
import { useSettings } from '@/db/use-query';
import { DIAL_STEP } from '@/lib/dial';
import { intervalAt, type IntervalPlan } from '@/lib/interval';
import { cancelIntervalAlerts, scheduleIntervalAlerts } from '@/lib/interval-alerts';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';

const roundChoices = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30];
/** Under the dial: an interval's times are shorter than a rest between sets. */
const workPresets = [20, 30, 40, 45, 60];
const restPresets = [10, 15, 20, 30, 60];

const beep = createAudioPlayer(require('../../assets/sounds/beep.wav'));

/** Work and rest in rounds, chosen here and then run on one screen. */
export default function IntervalScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  const [startedAt, setStartedAt] = useState<number | null>(null);
  // Work and Rest are set on the same dial, one at a time.
  const [dial, setDial] = useState<{ part: 'work' | 'rest'; open: boolean }>({ part: 'work', open: false });

  if (!settings) return null;

  const plan: IntervalPlan = {
    work: settings.interval_work,
    rest: settings.interval_rest,
    rounds: settings.interval_rounds,
  };

  if (startedAt != null) return <Running plan={plan} startedAt={startedAt} onStartedAt={setStartedAt} />;

  return (
    <View style={[styles.page, { backgroundColor: c.background, paddingBottom: insets.bottom + spacing.md }]}>
      <Stack.Screen
        options={{
          // Both are taken away while a timer runs, and options stay as they were last set.
          headerBackVisible: true,
          gestureEnabled: true,
          headerRight:
            Platform.OS === 'ios'
              ? () => <Button title="Done" size="small" header onPress={() => router.back()} />
              : undefined,
        }}
      />
      <ScrollView contentInsetAdjustmentBehavior="automatic" style={styles.fill}>
        <FormGroup>
          <Pressable
            accessibilityRole="button"
            onPress={() => setDial({ part: 'work', open: true })}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
            <FormRow label="Work" value={formatDuration(plan.work)} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setDial({ part: 'rest', open: true })}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
            <FormRow label="Rest" value={restTitle(plan.rest)} separator />
          </Pressable>
          <Menu
            fill
            title="Rounds"
            actions={roundChoices.map((rounds) => ({
              title: String(rounds),
              selected: rounds === plan.rounds,
              onPress: () => updateSetting(db, 'interval_rounds', rounds),
            }))}>
            <FormRow label="Rounds" value={String(plan.rounds)} separator />
          </Menu>
        </FormGroup>
      </ScrollView>
      <RestDial
        visible={dial.open}
        onClose={() => setDial({ ...dial, open: false })}
        title={dial.part === 'work' ? 'Work' : 'Rest'}
        seconds={plan[dial.part]}
        // A round has to have some work in it; rest can be off.
        min={dial.part === 'work' ? DIAL_STEP : 0}
        presets={dial.part === 'work' ? workPresets : restPresets}
        action="Done"
        onDone={(seconds) => updateSetting(db, dial.part === 'work' ? 'interval_work' : 'interval_rest', seconds)}
      />
      <Button
        title="Start"
        onPress={() => {
          const now = Date.now();
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' });
          setStartedAt(now);
          scheduleIntervalAlerts(plan, now);
        }}
      />
    </View>
  );
}

function Running({
  plan,
  startedAt,
  onStartedAt,
}: {
  plan: IntervalPlan;
  startedAt: number;
  onStartedAt: (at: number | null) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const separator = hex[useColorScheme() === 'dark' ? 'dark' : 'light'].separator;
  useKeepAwake();

  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const now = useNow(pausedAt == null, 200);
  const state = intervalAt(plan, (pausedAt ?? now) - startedAt);
  const done = state.phase === 'done';

  // Each change of phase beeps and buzzes, once.
  const change = `${state.phase}-${state.round}`;
  const lastChange = useRef(change);
  useEffect(() => {
    if (change === lastChange.current) return;
    lastChange.current = change;
    beep.seekTo(0);
    beep.play();
    if (done) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
  }, [change, done]);

  useEffect(() => () => void cancelIntervalAlerts(), []);

  // Back would end a running timer without a word. iOS has no back here; Android's asks first.
  const [confirm, confirmSheet] = useConfirm();
  usePreventRemove(!done, async () => {
    if (await confirm({ title: 'End timer?', action: 'End' })) onStartedAt(null);
  });

  const pause = () => {
    setPausedAt(Date.now());
    cancelIntervalAlerts();
  };
  const resume = () => {
    const resumedFrom = Date.now() - (pausedAt ?? Date.now());
    onStartedAt(startedAt + resumedFrom);
    scheduleIntervalAlerts(plan, startedAt + resumedFrom);
    setPausedAt(null);
  };

  return (
    <View style={[styles.page, { backgroundColor: c.background, paddingBottom: insets.bottom + spacing.md }]}>
      <Stack.Screen
        options={{ headerRight: undefined, headerBackVisible: false, gestureEnabled: false }}
      />
      <View style={[styles.fill, styles.center]}>
        <Ring
          progress={done ? 1 : state.remaining / state.length}
          size={280}
          color={state.phase === 'rest' ? separator : c.accent}
          track={c.accentTint}>
          {done ? (
            <Text style={[styles.time, { color: c.text }]}>Done</Text>
          ) : (
            <>
              <Text style={[styles.phase, { color: c.textSecondary }]}>{state.phase === 'work' ? 'Work' : 'Rest'}</Text>
              <Text style={[styles.time, { color: c.text }]}>{formatDuration(Math.ceil(state.remaining))}</Text>
            </>
          )}
        </Ring>
        {!done && (
          <Text style={[styles.round, { color: c.textSecondary }]}>
            Round {state.round} of {plan.rounds}
          </Text>
        )}
      </View>
      {done ? (
        <Button title="Close" onPress={() => router.back()} />
      ) : (
        <>
          <Button title={pausedAt == null ? 'Pause' : 'Resume'} onPress={pausedAt == null ? pause : resume} />
          <Button title="End" variant="plain" onPress={() => onStartedAt(null)} />
        </>
      )}
      {confirmSheet}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: spacing.md, gap: spacing.sm },
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  phase: { fontSize: 20, fontWeight: '600' },
  time: { fontSize: 64, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  round: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
