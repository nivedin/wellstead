import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router, Stack, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useConfirm } from '@/components/confirm';
import { GO, GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Page, usePage } from '@/components/page/page';
import { DialSheet, RestDial, restTitle } from '@/components/rest-dial';
import { EDGE, RoundButton, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { updateSetting } from '@/db/settings';
import { useDb } from '@/db/use-db';
import { useSettings } from '@/db/use-query';
import { intervalAt, intervalLength, type IntervalPlan } from '@/lib/interval';
import { cancelIntervalAlerts, scheduleIntervalAlerts } from '@/lib/interval-alerts';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { REST_STEP } from '@/lib/rest-times';
import { playBeep } from '@/lib/sounds';
import { heavyWidth } from '@/lib/system-font';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { useWindowInsets } from '@/lib/window-insets';

/** An interval's times are shorter than a rest between sets. */
const workPresets = [20, 30, 40, 45, 60];
const restPresets = [0, 10, 15, 20, 30];
const roundPresets = [4, 6, 8, 10, 12];
const MOST_ROUNDS = 30;

type Part = 'work' | 'rest' | 'rounds';

/** Work and rest in rounds, chosen here and then run on one screen. */
export default function IntervalScreen() {
  const db = useDb();
  const settings = useSettings();
  const [startedAt, setStartedAt] = useState<number | null>(null);
  // Which is being set. It keeps it while its sheet closes.
  const [dial, setDial] = useState<{ part: Part; open: boolean }>({ part: 'work', open: false });

  if (!settings) return null;

  const plan: IntervalPlan = {
    work: settings.interval_work,
    rest: settings.interval_rest,
    rounds: settings.interval_rounds,
  };

  if (startedAt != null) return <Running plan={plan} startedAt={startedAt} onStartedAt={setStartedAt} />;

  const start = () => {
    const now = Date.now();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setStartedAt(now);
    scheduleIntervalAlerts(plan, now, settings.alarms_due);
    if (settings.alarms_due) updateSetting(db, 'alarms_due', false);
  };
  const close = () => setDial({ ...dial, open: false });

  return (
    <Page
      titled
      over
      leave="close"
      title="Interval Timer"
      foot={<GoButton kind="start" title="Start" onPress={start} />}>
      {/* A swipe is taken away while a timer runs, and options stay as they were last set. */}
      <Stack.Screen options={{ gestureEnabled: true }} />
      <Parts plan={plan} onOpen={(part) => setDial({ part, open: true })} />
      {dial.part === 'rounds' ? (
        <DialSheet
          visible={dial.open}
          onClose={close}
          title="Rounds"
          value={plan.rounds}
          from={1}
          to={MOST_ROUNDS}
          step={1}
          long={5}
          nudge={1}
          say={String}
          presets={roundPresets}
          action="Done"
          onDone={(rounds) => updateSetting(db, 'interval_rounds', rounds)}
        />
      ) : (
        <RestDial
          key={dial.part}
          visible={dial.open}
          onClose={close}
          title={dial.part === 'work' ? 'Work' : 'Rest'}
          seconds={plan[dial.part]}
          // A round has to have some work in it; rest can be off.
          min={dial.part === 'work' ? REST_STEP : 0}
          presets={dial.part === 'work' ? workPresets : restPresets}
          action="Done"
          onDone={(seconds) => updateSetting(db, dial.part === 'work' ? 'interval_work' : 'interval_rest', seconds)}
        />
      )}
    </Page>
  );
}

/** One of the three has this much of the page, or less on a small one; and the button at the foot, this. */
const PART = 162;
const FOOT = GO + 64;
const NUMBER = 120;

/** What the timer is made of, each number to be changed by a tap. */
function Parts({ plan, onOpen }: { plan: IntervalPlan; onOpen: (part: Part) => void }) {
  const paper = usePaper();
  const { heading, tall } = usePage();
  const { bottom } = useWindowInsets();
  const high = Math.min(PART, (tall - heading - bottom - FOOT) / 3);
  const size = Math.round(Math.min(NUMBER, high * 0.74));
  const parts: [part: Part, word: string, text: string][] = [
    ['work', 'Work', formatDuration(plan.work)],
    ['rest', 'Rest', restTitle(plan.rest)],
    ['rounds', 'Rounds', String(plan.rounds)],
  ];
  return (
    <View style={{ paddingTop: heading + (high === PART ? 22 : 0) }}>
      {parts.map(([part, word, text]) => (
        <Pressable
          key={part}
          accessibilityRole="button"
          accessibilityLabel={`${word}, ${text}`}
          onPress={() => onOpen(part)}
          style={({ pressed }) => [styles.part, { height: high }, pressed && styles.pressed]}>
          <Text
            allowFontScaling={false}
            style={[
              styles.number,
              {
                fontSize: size,
                lineHeight: size * 1.2,
                letterSpacing: -0.05 * size,
                color: text === 'Off' ? paper.faint : paper.ink,
              },
            ]}>
            {text}
          </Text>
          <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.word, { color: paper.dim }]}>
            {word}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const CLOCK = 178;
/** How close its figures stand, of their size. */
const TIGHT = 0.055;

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
  const paper = usePaper();
  const insets = useWindowInsets();
  const { width } = useWindowDimensions();
  useKeepAwake();

  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const now = useNow(pausedAt == null, 200);
  const state = intervalAt(plan, (pausedAt ?? now) - startedAt);
  const done = state.phase === 'done';
  const working = state.phase === 'work';

  // Each change of phase beeps and buzzes, once.
  const change = `${state.phase}-${state.round}`;
  const lastChange = useRef(change);
  useEffect(() => {
    if (change === lastChange.current) return;
    lastChange.current = change;
    playBeep();
    if (done) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
  }, [change, done]);

  useEffect(() => () => void cancelIntervalAlerts(), []);

  // The way out is a tap from Pause, and Android's back a slip: a running timer isn't ended without a word.
  const [confirm, confirmSheet] = useConfirm();
  const end = async () => {
    if (await confirm({ title: 'End timer?', action: 'End' })) onStartedAt(null);
  };
  usePreventRemove(!done, end);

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

  // All of it once it's over: how long that took.
  const clock = formatDuration(done ? intervalLength(plan) : Math.ceil(state.remaining));
  const wide = heavyWidth(clock, CLOCK) - clock.length * TIGHT * CLOCK;
  const size = Math.round(Math.min(CLOCK, (CLOCK * (width - EDGE * 2)) / wide));
  const phase = done ? 'Done' : working ? 'Work' : 'Rest';
  const round = done
    ? `${plan.rounds} ${plan.rounds === 1 ? 'round' : 'rounds'}`
    : `Round ${state.round} of ${plan.rounds}`;

  return (
    // On iOS it's on a sheet, under the status bar.
    <View
      style={[
        styles.page,
        { backgroundColor: paper.page, paddingTop: process.env.EXPO_OS === 'ios' ? 0 : insets.top },
      ]}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.glow,
          {
            opacity: working && pausedAt == null ? 1 : 0,
            experimental_backgroundImage: `radial-gradient(74% 40% at 50% 42%, ${c.accent}${paper.dark ? '40' : '26'}, ${c.accent}00)`,
          },
        ]}
      />
      <View style={styles.middle}>
        <Text style={[words.text, { color: paper.dim }]}>{round}</Text>
        <Text
          accessibilityRole="timer"
          allowFontScaling={false}
          style={[
            styles.clock,
            {
              fontSize: size,
              lineHeight: size * 1.2,
              letterSpacing: -TIGHT * size,
              color: paper.ink,
              opacity: pausedAt == null ? 1 : 0.62,
            },
          ]}>
          {clock}
        </Text>
        <Text
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          style={[styles.phase, { color: working || done ? c.accent : paper.ink }]}>
          {phase}
        </Text>
        <Beads count={plan.rounds} round={done ? plan.rounds + 1 : state.round} />
      </View>
      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom + 6, EDGE) }]}>
        {!done && <RoundButton icon={{ ios: 'xmark', android: 'close' }} label="End" onPress={end} />}
        <View style={styles.main}>
          {done ? (
            <GoButton kind="close" title="Close" onPress={() => router.back()} />
          ) : (
            <GoButton
              kind={pausedAt == null ? 'pause' : 'resume'}
              title={pausedAt == null ? 'Pause' : 'Resume'}
              onPress={pausedAt == null ? pause : resume}
            />
          )}
        </View>
      </View>
      {confirmSheet}
    </View>
  );
}

/** A bead for each round: those behind, the one it's in, and those to come. */
function Beads({ count, round }: { count: number; round: number }) {
  const c = useColors();
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const apart = Math.min(28, (width - EDGE * 2) / count);
  const size = Math.round(Math.min(12, apart * 0.52));
  return (
    <View
      style={[styles.beads, { gap: apart - size }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
        <View
          key={n}
          style={[
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: n < round ? paper.ink : n === round ? c.accent : paper.off,
            },
            n === round && size > 8 && { boxShadow: `0 0 0 5px ${c.accent}42, 0 0 24px ${c.accent}` },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  part: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: EDGE },
  pressed: { opacity: 0.55 },
  number: { marginLeft: -5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  word: { fontSize: 19, lineHeight: 26, letterSpacing: -0.3 },
  page: { flex: 1 },
  glow: { transitionProperty: 'opacity', transitionDuration: 400 },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  clock: { marginTop: 26, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  phase: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -1 },
  beads: { flexDirection: 'row', justifyContent: 'center', height: 12, alignItems: 'center', marginTop: 64 },
  foot: { flexDirection: 'row', gap: 12, paddingHorizontal: EDGE },
  main: { flex: 1 },
});
