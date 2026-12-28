import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  LinearTransition,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Other, TEXT_SCALE } from '@/components/onboarding/controls';
import { unpackAll } from '@/components/onboarding/pictures';
import { Plinth, plinthPictures } from '@/components/onboarding/plinth';
import { Pools, Scene } from '@/components/onboarding/scene';
import { nudge, put, Turn, useStep, useTurned, type Steps } from '@/components/onboarding/turn';
import { GoButton, StepButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { ProteinSheet } from '@/components/protein/today-sheet';
import { hour12 } from '@/components/time-sheet';
import { startingKg } from '@/components/weight-log';
import { useAccent, useColors } from '@/constants/theme';
import { listBodyWeight } from '@/db/body-weight';
import { deleteProtein, lastProtein, listProtein, logProtein, onDay, reachProtein } from '@/db/protein';
import { updateSetting, type Settings } from '@/db/settings';
import type { Protein } from '@/db/types';
import { useQuery, useSettings } from '@/db/use-query';
import { addDays, startOfDay } from '@/lib/days';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';
import { fitStep, OVER, pageOf, SIDE } from '@/lib/onboarding/fit';
import { DIALS, perPoint, said, type Says } from '@/lib/onboarding/plinth';
import { PROTEIN_ENTRY, PROTEIN_GOAL, proteinSum } from '@/lib/protein';
import { turnOnProteinQuestion } from '@/lib/protein-question';
import { parseReminderTime } from '@/lib/reminder-times';
import { toDisplayWeight } from '@/lib/units';
import { useNow } from '@/lib/use-now';

/** What the page is for now: logging, the goal, the time of the question at night, or its answer. */
type Mode = 'log' | 'goal' | 'time' | 'ask';

const titles: Record<Mode, string> = { log: 'Protein', ask: 'Protein', goal: 'Daily goal', time: 'Question at night' };

const times: Steps = { step: 15, least: DIALS.night.least, most: DIALS.night.most };
const usualTime = 21 * 60 + 30;
const clock: Says = hour12 ? 'clock12' : 'clock';

/** How long the light and the number take to rise, how much longer when that's all the way, and to fall. */
const RISES = 620;
const WHOLE = 260;
const FALLS = 420;
/** What was just logged can be taken back for this long. */
const UNDO = 4200;
/** An answer from outside waits for the page to be there. */
const ARRIVES = 500;

/** A day as a sentence has it: "today", "yesterday", "on Friday". */
function dayWord(day: number, today: number): string {
  if (day === today) return 'today';
  if (day === addDays(today, -1)) return 'yesterday';
  return `on ${new Date(day).toLocaleDateString(undefined, { weekday: 'long' })}`;
}

/**
 * The day's protein: someone lit as far as it's got, and a dial for how much to log. `mode` opens it on the goal, the
 * question's time or the question itself, `day` on a day before today, as when that's answered after midnight, and
 * `logged` is an entry just made elsewhere, to be seen going in.
 */
export default function ProteinScreen() {
  const params = useLocalSearchParams<{ mode?: Mode; day?: string; logged?: string }>();
  const paper = usePaper();
  const today = startOfDay(useNow(true, 60_000));
  const day = Number(params.day) > 0 ? Math.min(startOfDay(Number(params.day)), today) : today;
  const settings = useSettings();
  const entries = useQuery((db) => listProtein(db, day), [day], { tables: ['protein'] });
  const last = useQuery(lastProtein, [], { tables: ['protein'] });
  const weights = useQuery(listBodyWeight, [], { tables: ['body_weight'] });
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  return (
    <View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize((was) => (was?.width === width && was.height === height ? was : { width, height }));
      }}
      style={[styles.page, { backgroundColor: paper.page }]}>
      {size && settings && entries && last !== undefined && weights && (
        <Day
          key={[day, params.mode, params.logged].join()}
          size={size}
          settings={settings}
          entries={entries}
          amount={last ?? PROTEIN_ENTRY.usual}
          kg={weights[0]?.kg ?? null}
          day={day}
          today={today}
          first={params.mode ?? 'log'}
          logged={params.logged}
        />
      )}
    </View>
  );
}

type Props = {
  size: { width: number; height: number };
  settings: Settings;
  entries: Protein[];
  /** What the dial starts on. */
  amount: number;
  kg: number | null;
  day: number;
  today: number;
  first: Mode;
  logged?: string;
};

function Day({ size, settings, entries, amount, kg, day, today, first, logged }: Props) {
  const db = useSQLiteContext();
  const paper = usePaper();
  const c = useColors();
  const accent = useAccent();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const { dark } = paper;

  const goal = settings.protein_goal;
  const eaten = entries.reduce((sum, { grams }) => sum + grams, 0);
  const reached = goal > 0 && eaten >= goal;
  const [just] = useState(() => entries.find(({ id }) => id === logged));
  const [mode, setMode] = useState<Mode>(first === 'ask' && reached ? 'log' : first);
  /** What was just logged, while it can be taken back. */
  const [note, setNote] = useState<{ id: string; grams: number } | null>(just ?? null);
  const [sheet, setSheet] = useState(false);

  const asks = parseReminderTime(settings.protein_reminder);
  /** Whether it was on when its page opened, which keeps its buttons as they are until it's left. */
  const [on, setOn] = useState(asks !== null);
  const entry = useTurned(amount);
  const [suggested] = useState(() => goal || proteinSum(settings.training_goal, kg ?? startingKg, null).grams);
  const target = useTurned(suggested);
  const night = useTurned(asks ? asks.hour * 60 + asks.minute : usualTime);
  const setting = mode === 'goal' || mode === 'time';
  const steps = { log: PROTEIN_ENTRY, ask: PROTEIN_ENTRY, goal: PROTEIN_GOAL, time: times }[mode];
  const turned = { log: entry, ask: entry, goal: target, time: night }[mode];
  const dial = { log: DIALS.entry, ask: null, goal: DIALS.protein, time: DIALS.night }[mode];
  const dose = useStep(entry, amount);
  const aim = useStep(target, suggested);
  const hour = useStep(night, asks ? asks.hour * 60 + asks.minute : usualTime);

  // ---- The number and the light rise together as something's logged, and fall as it's taken back.
  const before = useRef(eaten - (just?.grams ?? 0));
  const arriving = useRef(just !== undefined);
  const [start] = useState(eaten - (just?.grams ?? 0));
  const shown = useSharedValue(start);
  const top = useSharedValue(goal);
  const edge = useSharedValue(0);
  useEffect(() => {
    const from = before.current;
    before.current = eaten;
    const part = eaten > 0 && eaten < goal ? 0.55 : 0;
    if (from >= eaten || still) {
      shown.set(withTiming(eaten, { duration: still ? 0 : FALLS, easing: Easing.out(Easing.cubic) }));
      edge.set(withTiming(part, { duration: FALLS }));
      return;
    }
    const whole = from < goal && eaten >= goal;
    const wait = arriving.current ? ARRIVES : 0;
    arriving.current = false;
    const ms = RISES + (whole ? WHOLE : 0);
    shown.set(withDelay(wait, withTiming(eaten, { duration: ms, easing: Easing.out(Easing.cubic) })));
    if (goal > 0) edge.set(withDelay(wait, withSequence(withTiming(1, { duration: 120 }), withDelay(ms * 0.5, withTiming(part, { duration: ms * 0.4 })))));
    if (!whole) return;
    const full = setTimeout(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), wait + ms * 0.8);
    return () => clearTimeout(full);
  }, [eaten, goal, still, shown, edge]);
  useEffect(() => {
    top.set(top.get() > 0 && !still ? withTiming(goal, { duration: FALLS }) : goal);
  }, [goal, still, top]);
  const level = useDerivedValue(() => (top.get() > 0 ? Math.min(1, shown.get() / top.get()) : 0));
  const text = useDerivedValue(() => {
    if (mode === 'goal') return said(target.on.get(), 'whole');
    if (mode === 'time') return said(night.on.get(), clock);
    return said(shown.get(), 'whole');
  });
  const to = useDerivedValue(() => (setting ? text.get() : String(eaten)));
  const none = useSharedValue(0);
  const tall = useSharedValue(178);

  useEffect(() => {
    if (!note) return;
    const gone = setTimeout(() => setNote(null), UNDO + (note.id === logged ? ARRIVES : 0));
    return () => clearTimeout(gone);
  }, [note, logged]);

  const add = async (work: () => Promise<{ id: string; grams: number } | null>) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const made = await work();
    setMode('log');
    if (!made) return;
    setNote(made);
    AccessibilityInfo.announceForAccessibility(`${eaten + made.grams}${goal > 0 ? ` of ${goal}` : ''} grams`);
  };
  const log = () =>
    add(async () => {
      const grams = entry.on.get();
      return { id: await logProtein(db, grams, onDay(day)), grams };
    });
  const yes = () =>
    add(async () => {
      const id = await reachProtein(db, day);
      return id === null ? null : { id, grams: goal - eaten };
    });
  const undo = async () => {
    if (!note) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setNote(null);
    await deleteProtein(db, note.id);
  };

  // ---- Setting the goal and the time, on the same picture
  const open = (to: 'goal' | 'time') => {
    setSheet(false);
    setNote(null);
    setOn(asks !== null);
    setMode(to);
  };
  /** Back to logging, or to what opened the page for this. */
  const leave = () => {
    if (first === mode) return router.back();
    if (goal) put(target, goal);
    if (asks) put(night, asks.hour * 60 + asks.minute);
    setMode('log');
  };
  const close = () => (setting ? leave() : router.back());
  const onBack = useEffectEvent(() => {
    close();
    return true;
  });
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => onBack());
    return () => back.remove();
  }, []);

  const main = async () => {
    if (mode === 'log') return log();
    if (mode === 'ask') return yes();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const value = turned.on.get();
    // Turned to, it's what's set, whether or not it was before.
    if (mode === 'goal') await updateSetting(db, 'protein_goal', value);
    else await turnOnProteinQuestion(db, { hour: Math.floor(value / 60), minute: value % 60 });
    if (first === mode) router.back();
    else setMode('log');
  };
  const other =
    mode === 'ask'
      ? { title: 'No', do: () => router.back() }
      : mode === 'time' && on
        ? { title: 'Off', do: () => updateSetting(db, 'protein_reminder', '').then(leave) }
        : mode === 'goal' && goal > 0
          ? { title: 'Off', do: () => updateSetting(db, 'protein_goal', 0).then(leave) }
          : null;

  const page = pageOf(size.width, size.height, insets);
  const fit = fitStep('protein', page, page.go);
  const word = dayWord(day, today);
  const label = { log: 'Protein to log', ask: '', goal: 'Daily goal', time: 'Time' }[mode];
  const step = (way: 1 | -1) => void nudge(turned, way, steps);

  const quiet = [styles.said, { color: paper.dim }];
  const strong = [styles.said, styles.strong, { color: paper.ink }];
  const info = () => {
    if (note) {
      return (
        <>
          <Text maxFontSizeMultiplier={TEXT_SCALE} style={quiet}>
            Logged {note.grams} g
          </Text>
          <Pressable accessibilityRole="button" hitSlop={12} onPress={undo} style={({ pressed }) => pressed && styles.pressed}>
            <Text maxFontSizeMultiplier={TEXT_SCALE} style={strong}>
              Undo
            </Text>
          </Pressable>
        </>
      );
    }
    switch (mode) {
      case 'ask':
        return (
          <Text maxFontSizeMultiplier={TEXT_SCALE} accessibilityRole="header" style={strong}>
            Did you reach {goal} g {word}?
          </Text>
        );
      case 'time':
        return (
          <Text maxFontSizeMultiplier={TEXT_SCALE} style={quiet}>
            Only when you’re short
          </Text>
        );
      case 'goal':
        return (
          <Text maxFontSizeMultiplier={TEXT_SCALE} style={[quiet, styles.figures]}>
            {kg === null ? ' ' : `${(aim / toDisplayWeight(kg, settings.unit)).toFixed(settings.unit === 'lb' ? 2 : 1)} g for each ${settings.unit}`}
          </Text>
        );
      case 'log':
        if (goal <= 0) {
          return (
            <Pressable accessibilityRole="button" hitSlop={12} onPress={() => open('goal')} style={({ pressed }) => pressed && styles.pressed}>
              <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.said, styles.strong, { color: c.accent }]}>
                Set a Goal
              </Text>
            </Pressable>
          );
        }
        return reached ? (
          <>
            <Icon ios="checkmark" android="check" size={17} weight="bold" color={paper.ink} />
            <Text maxFontSizeMultiplier={TEXT_SCALE} style={strong}>
              {goal} g reached
            </Text>
          </>
        ) : (
          <Text maxFontSizeMultiplier={TEXT_SCALE} style={quiet}>
            of {goal} g{day === today ? '' : ` ${word}`}
          </Text>
        );
    }
  };

  return (
    <>
      <Pools cold={mode === 'time' || mode === 'ask'} dark={dark} />
      <Scene shown forward about="50% 60%" load={() => unpackAll(dark, plinthPictures)} onGone={() => {}}>
        <Plinth
          fit={fit}
          dark={dark}
          accent={accent}
          text={text}
          to={to}
          word={mode === 'time' ? (hour12 ? 'PM' : '') : 'g'}
          by={setting ? turned.by : none}
          foot={mode === 'time' ? 272 : 292}
          most={mode === 'time' ? 150 : 200}
          turned={turned.at}
          dial={dial}
          dialSays={mode === 'time' ? clock : 'whole'}
          level={level}
          edge={edge}
          cm={tall}
        />
      </Scene>

      {dial && (
        <Turn
          key={mode}
          turned={turned}
          steps={steps}
          per={perPoint(dial)}
          scale={fit.k}
          label={label}
          value={mode === 'time' ? said(hour, clock) : `${mode === 'goal' ? aim : dose} grams`}
          onAdjust={step}
          onTurn={() => {}}
          onRest={() => {}}
          top={page.under}
          bottom={size.height - page.go + 12}>
          {mode === 'log' && (
            <Pressable
              accessible={false}
              onPress={() => setSheet(true)}
              style={{ position: 'absolute', left: fit.x + 40 * fit.k, width: 310 * fit.k, top: fit.y + 150 * fit.k - page.under, height: 122 * fit.k }}
            />
          )}
        </Turn>
      )}

      <View pointerEvents="box-none" style={[styles.bar, { top: insets.top }]}>
        <Round label="Close" ios="chevron.down" android="keyboard_arrow_down" onPress={close} />
        <Animated.View key={titles[mode]} entering={fadeIn(200)} exiting={fadeOut(100)} style={styles.titled}>
          <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={TEXT_SCALE} style={strong}>
            {titles[mode]}
          </Text>
        </Animated.View>
        {mode === 'log' ? <Round label="What you’ve had" ios="ellipsis" android="more_horiz" onPress={() => setSheet(true)} /> : <View style={styles.round} />}
      </View>
      <Animated.View
        key={note ? note.id : `${mode} ${reached} ${goal > 0}`}
        entering={fadeIn(200)}
        exiting={fadeOut(120)}
        pointerEvents="box-none"
        accessibilityLiveRegion="polite"
        style={[styles.info, { top: insets.top + 50 }]}>
        {info()}
      </Animated.View>

      {dial && (
        <Animated.View entering={riseIn(8, still).duration(340)} exiting={fadeOut(140)} pointerEvents="box-none" style={[styles.sides, { top: page.go - OVER.steps }]}>
          <StepButton icon={{ ios: 'minus', android: 'remove' }} label="Less" onStep={() => step(-1)} />
          <StepButton icon={{ ios: 'plus', android: 'add' }} label="More" onStep={() => step(1)} />
        </Animated.View>
      )}
      <View pointerEvents="box-none" style={[styles.foot, { bottom: page.foot }]}>
        {other && (
          <Animated.View key={other.title} entering={fadeIn(260)} exiting={fadeOut(120)}>
            <Other title={other.title} onPress={other.do} />
          </Animated.View>
        )}
        <Animated.View layout={still ? undefined : LinearTransition.duration(300).easing(Easing.bezier(0.23, 1, 0.32, 1))} style={styles.main}>
          <GoButton kind={mode} title={{ log: `Log ${dose} g`, ask: 'Yes', goal: 'Save', time: on ? 'Save' : 'Ask Me' }[mode]} hushed={mode === 'log' && reached} onPress={main} />
        </Animated.View>
      </View>

      <ProteinSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title={word === 'today' ? 'Today' : word === 'yesterday' ? 'Yesterday' : word.slice(3)}
        entries={entries}
        today={today}
        settings={settings}
        onGoal={() => open('goal')}
        onTime={() => open('time')}
      />
    </>
  );
}

function Round({ label, ios, android, onPress }: { label: string; ios: 'chevron.down' | 'ellipsis'; android: 'keyboard_arrow_down' | 'more_horiz'; onPress: () => void }) {
  const paper = usePaper();
  return (
    <PressScale accessibilityLabel={label} scale={0.9} onPress={onPress} style={styles.round}>
      <Icon ios={ios} android={android} size={24} weight="semibold" color={paper.ink} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, overflow: 'hidden' },
  pressed: { opacity: 0.55 },
  bar: { position: 'absolute', left: 8, right: 8, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  round: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  titled: { flex: 1, alignItems: 'center' },
  info: { position: 'absolute', left: SIDE, right: SIDE, minHeight: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  said: { fontSize: 17, lineHeight: 24, letterSpacing: -0.2 },
  strong: { fontWeight: '600' },
  figures: { fontVariant: ['tabular-nums'] },
  sides: { position: 'absolute', left: SIDE, right: SIDE, flexDirection: 'row', justifyContent: 'space-between' },
  foot: { position: 'absolute', left: SIDE, right: SIDE, flexDirection: 'row', gap: 12 },
  main: { flex: 1 },
});
