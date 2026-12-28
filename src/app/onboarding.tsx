import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, BackHandler, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  KeyboardState,
  LinearTransition,
  useAnimatedKeyboard,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useConfirm } from '@/components/confirm';
import { stepGoals } from '@/components/goal-rows';
import { Icon } from '@/components/icon';
import { arrive, useTodayFit } from '@/components/onboarding/arrival';
import {
  Answers as Options,
  Back,
  Bars,
  Bell,
  Colors,
  Daily,
  Other,
  Question,
  Rises,
  TEXT_SCALE,
  Units,
  useRow,
  useTextScale,
  Week,
  type Answer,
} from '@/components/onboarding/controls';
import { NamedScene } from '@/components/onboarding/named';
import { unpackAll, useKept } from '@/components/onboarding/pictures';
import { Plinth, plinthPictures } from '@/components/onboarding/plinth';
import { ProteinSum } from '@/components/onboarding/protein-sum';
import { Pools, Scene } from '@/components/onboarding/scene';
import { GoalScene, HandsScene, pictures, WeekScene } from '@/components/onboarding/scenes';
import { SignInButtons } from '@/components/onboarding/sign-in';
import { nudge, put, Turn, useTurned, type Steps, type Turned } from '@/components/onboarding/turn';
import { GoButton, StepButton } from '@/components/one/controls';
import { Keys } from '@/components/one/pad';
import { Night, usePaper } from '@/components/one/paper';
import { loadPictures, warm } from '@/components/one/pictures';
import { TabSheet } from '@/components/tabs/tab-sheet';
import { picturesOf } from '@/components/tabs/today-stage';
import { hour12 } from '@/components/time-sheet';
import { startingKg, weightRange } from '@/components/weight-log';
import { Welcome } from '@/components/welcome/welcome';
import { accents } from '@/constants/accents';
import { useColors } from '@/constants/theme';
import { getSettings, setUnit, updateSetting, type Settings } from '@/db/settings';
import { saveAnswers } from '@/db/starter';
import { getAccount } from '@/db/sync';
import { trainingGoals, type TrainingGoal, type Unit } from '@/db/types';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import { abandonSignIn, canSignIn, finishSignIn, signIn, signInError, signOut, type PendingSignIn } from '@/lib/account';
import { pressKey, startEntry, type Entry, type Key } from '@/lib/keypad';
import { trainingGoalLabel } from '@/lib/labels';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';
import { firstShot, plainShot, trainedBy, type Held } from '@/lib/onboarding/first';
import { fitStep, fitWeek, footOf, GO, OVER, pageOf, SIDE, type Pictured } from '@/lib/onboarding/fit';
import { daysFor, planFor, weekOf, type Answers, type Gear, type Years } from '@/lib/onboarding/plan';
import { DIALS, perPoint, said, snapped, type Says } from '@/lib/onboarding/plinth';
import { after, before, stepsFor, type Known, type Step } from '@/lib/onboarding/steps';
import { PROTEIN_GOAL, proteinSum } from '@/lib/protein';
import { weeklySets } from '@/lib/recommend';
import { reminderSetting } from '@/lib/reminder-times';
import { hasData, type DataSummary, type Provider } from '@/lib/sync-protocol';
import { fades } from '@/lib/tabs/under';
import { fromDisplayWater, fromDisplayWeight, toDisplayWater, toDisplayWeight, waterGoals, waterUnit } from '@/lib/units';
import { remindersAllowed } from '@/lib/water-reminders';

/** Where they are: the first screen of all, a question, or back with an account that holds something. */
type At = Step | 'back' | null;
/** The pictures: one stays while the questions it answers go by. */
type Kind = 'back' | 'name' | 'goal' | 'hands' | 'week' | 'body' | 'plan';
type Body = 'weight' | 'height' | 'protein' | 'night';

const kinds: Record<Pictured, Kind> = {
  back: 'back',
  name: 'name',
  goal: 'goal',
  years: 'hands',
  gear: 'hands',
  days: 'week',
  weight: 'body',
  height: 'body',
  protein: 'body',
  night: 'body',
  color: 'plan',
  save: 'plan',
};
const pictured = (at: At): at is Pictured => at !== null && at !== 'every';
const kindOf = (at: At): Kind | null => (pictured(at) ? kinds[at] : null);
/** The order they come in, and what each has of its own to be made ready. */
const order: Kind[] = ['name', 'goal', 'hands', 'week', 'body', 'plan'];
const needs: Partial<Record<Kind, string[]>> = { goal: pictures.goal, hands: pictures.hands, week: pictures.week, body: plinthPictures };

const questions: Record<Step, string> = {
  name: 'What’s your name?',
  goal: 'What are you training for?',
  years: 'How long have you lifted?',
  gear: 'What do you train with?',
  days: 'Which days do you train?',
  weight: 'What do you weigh?',
  height: 'How tall are you?',
  protein: 'Your daily protein',
  night: 'One question at night',
  every: 'Every day',
  color: 'Pick a color',
  save: 'Save your workouts',
};

const goals: Answer<TrainingGoal>[] = trainingGoals.map((goal) => ({
  value: goal,
  title: trainingGoalLabel[goal],
  note: `${weeklySets[goal]} sets per muscle\na week`,
}));
const years: Answer<Years>[] = [
  { value: 'new', title: 'I’m New' },
  { value: 'some', title: 'A Year or Two' },
  { value: 'long', title: 'Longer' },
];
const gears: Answer<Gear>[] = [
  { value: 'gym', title: 'Full Gym' },
  { value: 'dumbbells', title: 'Dumbbells' },
  { value: 'none', title: 'No Equipment' },
];

/** What an account holds, as its count over "Workouts". */
const held: { kind: keyof DataSummary; one: string; many: string }[] = [
  { kind: 'workouts', one: 'Workout', many: 'Workouts' },
  { kind: 'templates', one: 'Template', many: 'Templates' },
  { kind: 'weigh_ins', one: 'Weigh-In', many: 'Weigh-Ins' },
  { kind: 'drinks', one: 'Drink', many: 'Drinks' },
];

const INCH = 2.54;
const heights = {
  cm: { step: 1, least: 130, most: 215 },
  ft: { step: INCH, least: 51 * INCH, most: 85 * INCH },
} satisfies Record<string, Steps>;
type HeightUnit = keyof typeof heights;
const startingCm = 175;
/** Centimetres to a point: someone grows by about as much as the finger moves. */
const GROWS = 0.42;
const grams: Steps = PROTEIN_GOAL;
const times: Steps = { step: 15, least: DIALS.night.least, most: DIALS.night.most };
const startingTime = 21 * 60 + 30;

const ease = Easing.bezier(0.23, 1, 0.32, 1);
/** How long the last picture takes to where Today has it. */
const HOMEWARD = 400;
/** How long the light takes up someone's body as their protein is worked out. */
const FILLS = 1150;
/** How long a page takes to be there, whatever it follows. */
const ARRIVES = 380;
/** Taps nearer than this to the last are the same one. */
const SAME = 220;

export default function OnboardingScreen() {
  const settings = useSettings();
  // Someone who left before the last question may be signed in already.
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  if (!settings || signedIn === undefined) return null;
  return <Onboarding settings={settings} signedIn={signedIn} />;
}

/** The nearest of `options`, which rise, a step on from it that `way`. */
function next(options: number[], value: number, way: 1 | -1): number {
  const at = options.reduce((best, option, i) => (Math.abs(option - value) < Math.abs(options[best] - value) ? i : best), 0);
  return options[Math.min(options.length - 1, Math.max(0, at + way))];
}

function Onboarding({ settings, signedIn }: { settings: Settings; signedIn: boolean }) {
  const db = useSQLiteContext();
  const paper = usePaper();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const { unit, accent } = settings;
  const { dark } = paper;

  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [path, setPath] = useState<{ id: number; at: At; was: At; forward: boolean }>({ id: 0, at: null, was: null, forward: true });
  const { at, was, forward } = path;
  /** The change whose last picture has gone. */
  const [cleared, setCleared] = useState(0);
  const [welcome, setWelcome] = useState(true);
  const [answers, setAnswers] = useState<Answers>({
    name: settings.name,
    goal: null,
    years: null,
    gear: null,
    days: null,
    kg: null,
    cm: null,
    grams: null,
    asks: '',
  });
  const set = (some: Partial<Answers>) => setAnswers((all) => ({ ...all, ...some }));
  const [named, setNamed] = useState(false);
  /** The name an account gave, which goes with it. */
  const [gave, setGave] = useState('');
  const known: Known = { named, weighed: answers.kg !== null, saved: signedIn || !canSignIn };

  // ---- Signing in
  const [signing, setSigning] = useState(false);
  const [busy, setBusy] = useState<Provider | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** A sign-in the server has accepted for an account with data, until they say what becomes of it, and where it was asked for. */
  const [returning, setReturning] = useState<{ pending: PendingSignIn; provider: Provider; from: null | 'save' } | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [confirm, confirmSheet] = useConfirm();
  /** On the way to Today: nothing's left to touch. */
  const [going, setGoing] = useState(false);

  // ---- What's turned
  const weight = useTurned(toDisplayWeight(startingKg, unit));
  const tall = useTurned(startingCm);
  const protein = useTurned(PROTEIN_GOAL.least);
  const night = useTurned(startingTime);
  const [time, setTime] = useState(startingTime);
  const [tallIn, setTallIn] = useState<HeightUnit>(unit === 'lb' ? 'ft' : 'cm');
  /** What the grams were worked out from: anything else, and they're worked out again. */
  const [workedFrom, setWorkedFrom] = useState('');
  const [why, setWhy] = useState(false);
  /** What's being typed in its place, here and where it's drawn. */
  const [typed, setTyped] = useState<Entry | null>(null);
  const typedText = useSharedValue<string | null>(null);
  const stopTyping = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    typedText.set(null);
    setTyped(null);
  };
  const [touched, setTouched] = useState(0);

  const goal = answers.goal ?? settings.training_goal;
  const kg = answers.kg ?? startingKg;
  const range = weightRange[unit];
  const weights: Steps = { step: 0.1, least: range.from, most: range.to };
  const weightDial = useMemo(() => ({ ...DIALS.weight, least: range.from, most: range.to }), [range]);
  const days = daysFor(answers);
  const plan = useMemo(() => planFor({ ...answers, days: daysFor(answers) }, new Date().getDay()), [answers]);
  const first = useMemo(() => firstShot(plan), [plan]);
  const week = useMemo(() => weekOf(plan), [plan]);
  /** The day whose muscles are lit: the first they'll train, till they've touched another. */
  const [touchedDay, setTouchedDay] = useState<number | null>(null);
  const lit = touchedDay ?? (plan.schedule[0].weekday + 6) % 7;
  const trained = useMemo(() => week[lit] && trainedBy(week[lit]), [week, lit]);

  // ---- Going through it
  const go = (to: At, on: boolean) => {
    if (Date.now() - touched < SAME) return;
    setTouched(Date.now());
    setTyped(null);
    setFailed(null);
    Keyboard.dismiss();
    if (to === null) setWelcome(true);
    if (to === 'days') setTouchedDay(null);
    if (to === 'protein') {
      const from = `${goal}:${answers.kg}:${answers.cm}`;
      const worked = answers.grams !== null && workedFrom === from ? answers.grams : proteinSum(goal, kg, answers.cm).grams;
      put(protein, worked);
      setWorkedFrom(from);
      set({ grams: worked });
    }
    setPath((path) => ({ id: path.id + 1, at: to, was: path.at, forward: on }));
  };

  /** What's under the mark now is the answer, even while it runs on. */
  const settle = () => {
    if (at === 'weight' && answers.kg !== null) set({ kg: fromDisplayWeight(weight.on.get(), unit) });
    if (at === 'height' && answers.cm !== null) set({ cm: tall.on.get() });
    if (at === 'protein') set({ grams: protein.on.get() });
    if (at === 'night') setTime(night.on.get());
  };

  const goHome = async (shot: Held, work: () => Promise<unknown>) => {
    setGoing(true);
    arrive(shot);
    if (!still) home.set(withTiming(1, { duration: HOMEWARD, easing: ease }));
    try {
      await Promise.all([work(), new Promise((done) => setTimeout(done, HOMEWARD + 40))]);
      await updateSetting(db, 'onboarded', true);
    } catch (error) {
      // Still here, to try again.
      arrive(null);
      home.set(withTiming(0, { duration: HOMEWARD, easing: ease }));
      setGoing(false);
      throw error;
    }
  };
  const finish = (last = answers) => goHome(first, () => saveAnswers(db, last));

  const onward = (step: Step | null, now = known) => {
    const to = after(step, now);
    if (to) go(to, true);
    else void finish();
  };

  const goBack = () => {
    if (typed) return stopTyping();
    if (returning) {
      // Backing out of the choice is backing out of the sign-in: nothing was touched.
      abandonSignIn(returning.pending);
      setReturning(null);
      go(returning.from, false);
      return;
    }
    settle();
    if (at !== null && at !== 'back') go(before(at, known), false);
  };

  useEffect(() => {
    if (at === null) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy && !deciding && !going) goBack();
      return true;
    });
    return () => back.remove();
  });

  const main = async () => {
    if (typed) return stopTyping();
    if (at === 'back') return restore();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    settle();
    if (at === 'night') {
      const minutes = night.on.get();
      const allowed = await remindersAllowed({ ask: true }).catch(() => false);
      set({ asks: allowed ? reminderSetting({ hour: Math.floor(minutes / 60), minute: minutes % 60 }) : '' });
    }
    if (at !== null) onward(at);
  };

  // ---- Signing in, at either end
  /** Someone new to an account: from the first page they go on to the questions, and from the last they're done. */
  const startNew = async (pending: PendingSignIn, provider: Provider, from: null | 'save', keep?: 'phone') => {
    await finishSignIn(db, pending, keep);
    setReturning(null);
    const given = pending.profile.given_name ?? '';
    const typed = answers.name.trim();
    const name = (typed !== gave && typed) || given;
    set({ name });
    setGave(typed === name ? '' : given);
    if (from === 'save') return finish({ ...answers, name });
    // Apple asked for it already, and says it only once.
    const own = provider === 'apple' && given !== '' && !(await getSettings(db)).name;
    if (own) await updateSetting(db, 'name', given);
    setNamed(own);
    onward(null, { ...known, named: own, saved: true });
  };

  const continueWith = async (provider: Provider) => {
    if (busy) return;
    const from = at === 'save' ? 'save' : null;
    setFailed(null);
    setBusy(provider);
    try {
      // Back at the start and signing in again: the account they came with wasn't the one they meant. What they've
      // answered since is theirs all the same, and what's on the dials is in this unit.
      if (signedIn) {
        await signOut(db, { discard: true });
        await setUnit(db, unit);
        await updateSetting(db, 'accent', accent);
      }
      const pending = await signIn(db, provider);
      if (!pending) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setSigning(false);
      // Coming back: they see what the account holds, and say whether to carry on with it.
      if (hasData(pending.data)) {
        setReturning({ pending, provider, from });
        go('back', true);
      } else await startNew(pending, provider, from);
    } catch (error) {
      setFailed(signInError(error));
    } finally {
      setBusy(null);
    }
  };

  const decide = async (task: (choice: NonNullable<typeof returning>) => Promise<void>) => {
    if (!returning || deciding) return;
    setFailed(null);
    setDeciding(true);
    try {
      await task(returning);
    } catch (error) {
      setFailed(signInError(error));
    } finally {
      setDeciding(false);
    }
  };
  const restore = () =>
    decide(async ({ pending }) => {
      await finishSignIn(db, pending);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await goHome(plainShot('Welcome Back'), async () => {});
    });
  const startFresh = async () => {
    if (!(await confirm({ title: 'Delete your account’s data?', action: 'Delete' }))) return;
    await decide(({ pending, provider, from }) => startNew(pending, provider, from, 'phone'));
  };

  const other = at === 'back' ? { title: 'Start Fresh', do: startFresh } : at === 'night' ? { title: 'Not Now', do: () => (settle(), set({ asks: '' }), onward('night')) } : null;

  // ---- The number that's turned, or typed
  const counted = useSharedValue(1);
  const weightText = useDerivedValue(() => {
    const own = typedText.get();
    return own !== null ? own || '0' : said(weight.on.get(), 'tenths');
  });
  const tallSays: Says = tallIn === 'ft' ? 'feet' : 'whole';
  const tallText = useDerivedValue(() => said(tall.on.get(), tallSays));
  const proteinText = useDerivedValue(() => {
    const own = typedText.get();
    if (own !== null) return own || '0';
    const all = protein.on.get();
    return said(counted.get() >= 1 ? all : Math.round((all * counted.get()) / 5) * 5, 'whole');
  });
  const proteinTo = useDerivedValue(() => typedText.get() ?? said(protein.on.get(), 'whole'));
  const clock: Says = hour12 ? 'clock12' : 'clock';
  const nightText = useDerivedValue(() => said(night.on.get(), clock));

  const field = at === 'weight' ? 'weight' : 'reps';
  const startTyping = () => {
    settle();
    const entry = startEntry(field, at === 'weight' ? said(weight.on.get(), 'tenths') : String(protein.on.get()));
    typedText.set(entry.text);
    setTyped(entry);
  };
  const press = (key: Key) => {
    if (!typed) return;
    // A weight goes to the tenth.
    if (!typed.fresh && key !== 'back' && /\.\d$/.test(typed.text)) return;
    const entry = pressKey(field, typed, key);
    setTyped(entry);
    typedText.set(entry.text);
    const value = Number(entry.text);
    if (!value) return;
    if (at === 'weight') {
      put(weight, snapped(value, 0.1, weights));
      set({ kg: fromDisplayWeight(weight.on.get(), unit) });
    } else {
      put(protein, snapped(value, 1, grams));
      set({ grams: protein.on.get() });
    }
  };
  // ---- The light in them: none until there's a sum to do, then up from their feet
  const level = useSharedValue(0);
  const edge = useSharedValue(0);
  useEffect(() => {
    if (at === 'weight' || at === 'height') {
      level.set(withTiming(0, { duration: 260 }));
      edge.set(withTiming(0, { duration: 260 }));
      return;
    }
    if (at !== 'protein' && at !== 'night') return;
    edge.set(0);
    if (at === 'night' || !forward || still) {
      level.set(withTiming(1, { duration: still && at === 'protein' ? 0 : 260 }));
      counted.set(1);
      return;
    }
    const rise = { duration: FILLS, easing: Easing.inOut(Easing.cubic) };
    const full = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    level.set(0);
    counted.set(0);
    edge.set(1);
    level.set(
      withDelay(
        200,
        withTiming(1, rise, (done) => {
          if (done) scheduleOnRN(full);
        }),
      ),
    );
    counted.set(withDelay(200, withTiming(1, rise)));
    edge.set(withDelay(200 + FILLS * 0.7, withTiming(0, { duration: FILLS * 0.3 })));
  }, [at, forward, still, level, edge, counted]);

  // ---- The page
  const typesIn = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (at !== 'name') return;
    // Once the page is in: the phone stops for a moment to load its keyboard, which would hold the picture up.
    const timer = setTimeout(() => typesIn.current?.focus(), ARRIVES);
    return () => clearTimeout(timer);
  }, [at]);
  const keyboard = useAnimatedKeyboard();
  const [keys, setKeys] = useState(process.env.EXPO_OS === 'ios' ? (insets.bottom > 0 ? 336 : 260) : 300);
  useEffect(() => {
    if (process.env.EXPO_OS !== 'ios') return;
    // Known before it's up, so what stands over it is there first.
    const coming = Keyboard.addListener('keyboardWillShow', (e) => setKeys(e.endCoordinates.height));
    return () => coming.remove();
  }, []);
  useAnimatedReaction(
    () => (keyboard.state.get() === KeyboardState.OPEN ? Math.round(keyboard.height.get()) : 0),
    (now, last) => {
      if (now > 0 && now !== last) scheduleOnRN(setKeys, now);
    },
  );
  const rests = Math.max(insets.bottom + 6, 20);
  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: -Math.max(0, keyboard.height.get() > 0 ? keyboard.height.get() + 16 - rests : 0) }] }));

  const row = useRow();
  const textScale = useTextScale();
  const today = useTodayFit();
  const home = useSharedValue(0);

  // What the next pictures are drawn from is unpacked while this one's looked at.
  const kind = kindOf(at);
  const leaving = cleared !== path.id && kindOf(was) !== kind ? kindOf(was) : null;
  const near = [kind, leaving].flatMap((k) => (k && needs[k]) ?? []);
  const ahead = at === null ? [] : order.slice(order.indexOf(kind === 'back' ? 'name' : (kind ?? 'body')) + 1).slice(0, 2);
  useKept(dark, near, ahead.flatMap((k) => needs[k] ?? []));
  const warmed = at === null ? 'front' : at === 'height' || at === 'protein' || at === 'night' || at === 'every' ? first.view : null;
  useEffect(() => {
    if (!warmed) return;
    let cool: (() => void)[] = [];
    // Once what's here has settled: this takes a moment of its own.
    const timer = setTimeout(() => (cool = picturesOf(warmed, 'bare', dark).map(({ side, names }) => warm(side, names))), at === null ? 5000 : 900);
    return () => {
      clearTimeout(timer);
      setTimeout(() => cool.forEach((undo) => undo()), 4000);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each picture
  }, [warmed, dark]);

  const question = at === null || at === 'back' ? null : questions[at];
  useEffect(() => {
    if (question) AccessibilityInfo.announceForAccessibility(question);
  }, [question]);

  const planFade = useSharedValue<readonly [number, number]>([400, 500]);
  const typedFade = useSharedValue<readonly [number, number]>([300, 410]);
  const goes = fades[first.view];
  const homeFade = useDerivedValue(() => {
    const t = home.get();
    const [from, to] = planFade.get();
    return [from + (goes[0] - from) * t, to + (goes[1] - to) * t] as const;
  });

  const screen = size && pageOf(size.width, size.height, insets);
  const typing = size && pageOf(size.width, size.height, insets, keys);
  const weekFit = screen && fitWeek(screen, textScale);
  const fitOf = (step: Pictured) => {
    if (step === 'days') return weekFit!.body;
    const on = step === 'name' ? typing! : screen!;
    return fitStep(step, on, footOf(step, on, step === 'goal' ? goals.length : 3, row));
  };

  // The last picture goes to where Today has it.
  const last = screen && fitOf(kind === 'back' ? 'back' : 'color');
  const homeward = useAnimatedStyle(() => {
    if (!last) return {};
    const t = home.get();
    const k = today.k / last.k;
    return {
      transform: [{ translateX: (today.x - last.x * k) * t }, { translateY: (today.y - last.y * k) * t }, { scale: 1 + (k - 1) * t }],
    };
  });

  const picture = (step: Pictured) => {
    const shared = { fit: fitOf(step), dark, accent };
    switch (kinds[step]) {
      case 'name':
        return (
          <NamedScene
            {...shared}
            {...plainShot('')}
            alive={false}
            fade={typedFade}
            text={answers.name || 'Your Name'}
            asked={answers.name === ''}
            typing={at === 'name'}
          />
        );
      case 'goal':
        return <GoalScene {...shared} goal={answers.goal} />;
      case 'hands':
        return <HandsScene {...shared} years={answers.years} gear={step === 'gear' ? answers.gear : null} felt={at === step} />;
      case 'week':
        return <WeekScene {...shared} trained={trained} />;
      case 'body':
        return <Plinth {...shared} {...bodies[step as Body]} level={level} edge={edge} cm={tall.at} measured={step === 'height'} typing={typed !== null} />;
      case 'plan':
      case 'back': {
        const { view, glow, name } = step === 'back' ? plainShot('Welcome Back') : first;
        return (
          <Animated.View style={[StyleSheet.absoluteFill, styles.corner, homeward]}>
            <NamedScene {...shared} view={view} glow={glow} alive={step !== 'back'} fade={homeFade} text={name} />
          </Animated.View>
        );
      }
    }
  };

  const bodies = {
    weight: { text: weightText, by: weight.by, known: answers.kg !== null || typed !== null, foot: 268, most: 160, turned: weight.at, dial: weightDial, dialSays: 'whole' as const },
    height: { text: tallText, by: tall.by, known: answers.cm !== null, foot: 268, most: 160, turned: tall.at, dial: null, dialSays: 'whole' as const },
    protein: { text: proteinText, to: proteinTo, by: protein.by, word: 'g', foot: 268, most: 160, turned: protein.at, dial: DIALS.protein, dialSays: 'whole' as const },
    night: { text: nightText, by: night.by, word: hour12 ? 'PM' : '', foot: 262, most: 150, turned: night.at, dial: DIALS.night, dialSays: clock },
  };

  /** What each thing on the plinth is turned with. */
  const turns: Record<Body, { turned: Turned; steps: Steps; per: number; label: string; value: string; keep: (value: number) => void; types?: boolean }> = {
    weight: {
      turned: weight,
      steps: weights,
      per: perPoint(weightDial),
      label: 'Weight',
      value: `${toDisplayWeight(kg, unit).toFixed(1)} ${unit}`,
      keep: (value) => set({ kg: fromDisplayWeight(value, unit) }),
      types: true,
    },
    height: {
      turned: tall,
      steps: heights[tallIn],
      per: GROWS,
      label: 'Height',
      value: tallIn === 'ft' ? said(answers.cm ?? startingCm, 'feet') : `${Math.round(answers.cm ?? startingCm)} cm`,
      keep: (cm) => set({ cm }),
    },
    protein: {
      turned: protein,
      steps: grams,
      per: perPoint(DIALS.protein),
      label: 'Daily protein',
      value: `${answers.grams ?? 0} grams`,
      keep: (value) => set({ grams: value }),
      types: true,
    },
    night: { turned: night, steps: times, per: perPoint(DIALS.night), label: 'Time', value: said(time, clock), keep: setTime },
  };

  const changeUnit = async (to: Unit) => {
    put(weight, snapped(toDisplayWeight(kg, to), 0.1, { least: weightRange[to].from, most: weightRange[to].to }));
    if (answers.cm === null) changeHeight(to === 'lb' ? 'ft' : 'cm');
    await setUnit(db, to);
  };
  const changeHeight = (to: HeightUnit) => {
    setTallIn(to);
    put(tall, snapped(tall.on.get(), heights[to].step, heights[to]));
  };
  const water = waterUnit(unit);
  const waterNow = toDisplayWater(settings.water_goal_ml, unit);

  if (!screen) {
    return (
      <View style={styles.page} onLayout={(e) => setSize(e.nativeEvent.layout)}>
        {/* The first screen is as the splash screen is until it knows how large it is. By its key it's the same one after. */}
        <Welcome key="welcome" shown onStart={() => {}} onSignIn={() => {}} onGone={() => {}} />
      </View>
    );
  }

  const answered: Partial<Record<Step, boolean>> = {
    name: answers.name.trim() !== '',
    goal: answers.goal !== null,
    years: answers.years !== null,
    gear: answers.gear !== null,
    weight: answers.kg !== null,
    height: answers.cm !== null,
  };
  const skips = at !== null && at !== 'back' && answered[at] === false && !typed;
  const title = typed ? 'Done' : at === 'back' ? 'Restore' : at === 'night' ? 'Ask Me' : skips ? 'Skip' : 'Continue';

  const turn = (step: Body) => {
    const { turned, steps, per, label, value, keep, types } = turns[step];
    const { k, x, y } = fitOf(step);
    const step_ = (way: 1 | -1) => keep(nudge(turned, way, steps));
    const upright = step === 'height';
    return (
      <>
        <Turn
          key={step}
          turned={turned}
          steps={steps}
          per={per}
          upright={upright}
          scale={k}
          label={label}
          value={value}
          onAdjust={step_}
          onType={types ? startTyping : undefined}
          onTurn={() => keep(turned.on.get())}
          onRest={keep}
          top={screen.under}
          bottom={size.height - screen.go + 12}>
          {types && (
            <Pressable
              accessible={false}
              onPress={startTyping}
              style={{ position: 'absolute', left: x + 40 * k, width: 310 * k, top: y + 150 * k - screen.under, height: 122 * k }}
            />
          )}
        </Turn>
        {!typed && (
          <Animated.View entering={riseIn(8, still).duration(340)} exiting={fadeOut(140)} pointerEvents="box-none" style={[styles.sides, { top: screen.go - OVER.steps }]}>
            <StepButton icon={{ ios: 'minus', android: 'remove' }} label={`Less ${label.toLowerCase()}`} onStep={() => step_(-1)} />
            <StepButton icon={{ ios: 'plus', android: 'add' }} label={`More ${label.toLowerCase()}`} onStep={() => step_(1)} />
          </Animated.View>
        )}
        {typed && types && (
          <Animated.View entering={riseIn(26, still).duration(300)} exiting={fadeOut(140)} style={[styles.pad, { bottom: screen.foot + GO + 12, experimental_backgroundImage: `linear-gradient(${paper.page}00, ${paper.page} 12%)` }]}>
            <Keys kind={field} row={56} onKey={press} />
          </Animated.View>
        )}
      </>
    );
  };

  const rate = proteinSum(goal, kg, answers.cm);
  const every = unit === 'lb' ? 'lb' : 'kg';
  const share = (answers.grams ?? 0) / toDisplayWeight(rate.counted, unit);

  const controls = () => {
    switch (at) {
      case null:
        return null;
      case 'name': {
        const { k, x, y } = fitOf('name');
        return (
          <TextInput
            ref={typesIn}
            value={answers.name}
            onChangeText={(name) => set({ name })}
            onSubmitEditing={main}
            submitBehavior="submit"
            accessibilityLabel="Your name"
            autoCapitalize="words"
            autoComplete="name-given"
            autoCorrect={false}
            caretHidden
            keyboardAppearance={dark ? 'dark' : 'light'}
            maxLength={40}
            returnKeyType="next"
            selectionColor="transparent"
            textContentType="givenName"
            underlineColorAndroid="transparent"
            style={[styles.input, { left: x + 20 * k, width: 350 * k, top: y + 116 * k, height: 104 * k }]}
          />
        );
      }
      case 'goal':
        return <Options bottom={size.height - screen.go + OVER.list} after={was === 'name' ? 200 : 0} options={goals} value={answers.goal} onChange={(goal) => set({ goal })} />;
      case 'years':
        return <Options bottom={size.height - screen.go + OVER.list} after={0} options={years} value={answers.years} onChange={(years) => set({ years, days: null })} />;
      case 'gear':
        return <Options bottom={size.height - screen.go + OVER.list} after={0} options={gears} value={answers.gear} onChange={(gear) => set({ gear })} />;
      case 'days':
        return (
          <Week
            fit={weekFit!}
            week={week.map((on) => on && on.name)}
            lit={lit}
            onTurn={(day) => {
              setTouchedDay(day);
              const others = days.filter((other) => other !== day);
              // There's always one to train on.
              if (others.length) set({ days: others.length < days.length ? others : [...days, day].sort() });
            }}
          />
        );
      case 'weight':
      case 'height':
      case 'night':
        return (
          <>
            {turn(at)}
            {at === 'night' && (
              <Animated.View
                entering={riseIn(-22, still).delay(240).duration(500)}
                pointerEvents="none"
                style={[styles.bell, { top: fitOf('night').y + 438 * fitOf('night').k }]}>
                <Bell grams={answers.grams ?? 0} />
              </Animated.View>
            )}
          </>
        );
      case 'protein':
        return (
          <>
            {turn('protein')}
            {!typed && (
              <Rises style={[styles.note, { top: screen.go - OVER.note }]}>
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setWhy(true)} style={({ pressed }) => [styles.why, pressed && styles.pressed]}>
                  <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.said, { color: paper.dim }]}>
                    {`${share.toFixed(unit === 'lb' ? 2 : 1)} g for each ${every}${rate.over === null ? '' : ' counted'}`}
                  </Text>
                  <Icon ios="chevron.right" android="chevron_right" size={14} weight="semibold" color={paper.dim} />
                </Pressable>
              </Rises>
            )}
          </>
        );
      case 'every': {
        const rows = answers.grams === null ? 2 : 3;
        const room = screen.go - screen.under;
        const gap = Math.max(0, Math.min(26, (room - 12 - rows * 112) / (rows - 1)));
        const top = screen.under + Math.min(50, Math.max(4, (room - rows * 112 - (rows - 1) * gap) / 2));
        const setWater = (way: 1 | -1) => () => {
          Haptics.selectionAsync();
          updateSetting(db, 'water_goal_ml', fromDisplayWater(next(waterGoals[water], waterNow, way), unit));
        };
        const setSteps = (way: 1 | -1) => () => {
          Haptics.selectionAsync();
          updateSetting(db, 'step_goal', next(stepGoals, settings.step_goal, way));
        };
        const setGrams = (way: 1 | -1) => () => set({ grams: nudge(protein, way, grams) });
        return (
          <>
            <Rises style={[styles.every, { top, gap }]}>
              {answers.grams !== null && <Daily name="Protein" figure={String(answers.grams)} unit="g" onLess={setGrams(-1)} onMore={setGrams(1)} />}
              <Daily name="Water" figure={waterNow.toLocaleString()} unit={water} onLess={setWater(-1)} onMore={setWater(1)} />
              <Daily name="Steps" figure={settings.step_goal.toLocaleString()} onLess={setSteps(-1)} onMore={setSteps(1)} />
            </Rises>
            {/* Drawn ahead of the page that shows them, as each plate takes a moment. */}
            <Ahead>
              <Colors top={0} value={accent} onChange={() => {}} />
            </Ahead>
          </>
        );
      }
      case 'color':
        return (
          <>
            <Animated.Text
              key={accent}
              entering={fadeIn(200)}
              maxFontSizeMultiplier={TEXT_SCALE}
              style={[styles.colorName, { top: screen.go - OVER.named, color: paper.ink }]}>
              {accents[accent].name}
            </Animated.Text>
            <Colors top={screen.go - OVER.colors} value={accent} onChange={(id) => updateSetting(db, 'accent', id)} />
          </>
        );
      case 'save':
        return (
          <Rises style={[styles.save, { bottom: process.env.EXPO_OS === 'ios' ? Math.max(insets.bottom - 19, 12) : insets.bottom + 4 }]}>
            <SignInButtons busy={busy} failed={failed} onPress={continueWith} />
          </Rises>
        );
      case 'back':
        return (
          <>
            <Rises style={[styles.counts, { top: screen.go - OVER.counts }]}>
              {held
                .filter(({ kind }) => (returning?.pending.data[kind] ?? 0) > 0)
                .map(({ kind, one, many }) => {
                  const count = returning!.pending.data[kind];
                  return (
                    <View key={kind} accessible style={styles.count}>
                      <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.counted, { color: paper.ink }]}>
                        {count.toLocaleString()}
                      </Text>
                      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={TEXT_SCALE} style={[styles.countedName, { color: paper.dim }]}>
                        {count === 1 ? one : many}
                      </Text>
                    </View>
                  );
                })}
            </Rises>
            <View accessibilityLiveRegion="polite" style={[styles.note, { top: screen.go - OVER.note }]}>
              {failed && (
                <Animated.View entering={fadeIn(200)} style={styles.why}>
                  <Icon ios="exclamationmark.triangle.fill" android="error" size={16} color={c.destructive} />
                  <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.said, styles.strong, { color: paper.ink }]}>
                    {failed}
                  </Text>
                </Animated.View>
              )}
            </View>
          </>
        );
    }
  };

  // Every question there could be, so the bars stay as they are when one's left out.
  const bars = stepsFor({ ...known, weighed: true, saved: known.saved && at !== 'save' });

  return (
    <View
      pointerEvents={going ? 'none' : 'auto'}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize((was) => (was?.width === width && was.height === height ? was : { width, height }));
      }}
      style={[styles.page, { backgroundColor: paper.page }]}>
      {/* The first screen is dark whatever the phone's own is; the questions are as it is. */}
      {process.env.EXPO_OS === 'ios' ? (
        <Stack.Screen options={{ statusBarStyle: at === null ? 'light' : 'auto' }} />
      ) : (
        <StatusBar style={at === null ? 'light' : 'auto'} />
      )}

      <Pools cold={at === 'night'} dark={dark} />
      {[leaving, kind].map((k) => {
        if (!k) return null;
        const step = k === kind ? at : was;
        if (!pictured(step)) return null;
        return (
          <Scene
            key={k}
            shown={k === kind}
            forward={forward}
            about={k === 'body' ? '50% 60%' : undefined}
            load={() =>
              needs[k]
                ? unpackAll(dark, needs[k])
                : Promise.all(picturesOf(k === 'plan' ? first.view : 'front', 'bare', dark).map(({ side, names }) => loadPictures(side, names)))
            }
            onGone={() => setCleared(path.id)}>
            {picture(step)}
          </Scene>
        );
      })}

      <Animated.View
        pointerEvents="box-none"
        accessibilityElementsHidden={at === null}
        importantForAccessibility={at === null ? 'no-hide-descendants' : 'auto'}
        style={[StyleSheet.absoluteFill, { opacity: going ? 0 : 1, transitionProperty: 'opacity', transitionDuration: 220 }]}>
        <Animated.View key={at} exiting={fadeOut(110)} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          {question && (
            <Question
              top={screen.ask}
              room={at === 'weight' || at === 'height' ? 84 : at === 'save' ? 88 : 0}
              detail={at === 'days' ? `${days.length} ${days.length === 1 ? 'day' : 'days'} a week` : undefined}>
              {question}
            </Question>
          )}
          {controls()}
          {at === 'weight' && <Units top={screen.ask - 5} options={['kg', 'lb'] as const} value={unit} onChange={changeUnit} />}
          {at === 'height' && <Units top={screen.ask - 5} options={['cm', 'ft'] as const} value={tallIn} onChange={changeHeight} />}
          {at === 'save' && (
            <Rises style={[styles.later, { top: screen.ask - 5 }]}>
              <Pressable accessibilityRole="button" disabled={busy !== null} onPress={() => finish()} style={({ pressed }) => [styles.laterTouch, pressed && styles.pressed]}>
                <Text maxFontSizeMultiplier={1.1} style={[styles.said, { color: paper.ink }]}>
                  Not Now
                </Text>
              </Pressable>
            </Rises>
          )}
        </Animated.View>

        <Back top={screen.back} shown={at !== null && !busy && !deciding} onPress={goBack} />
        <Bars top={screen.bars} count={bars.length} at={at === null || at === 'back' ? 0 : bars.indexOf(at)} shown={at !== null && at !== 'back'} />

        {at !== null && at !== 'save' && (
          <Animated.View entering={fadeIn(200)} exiting={fadeOut(140)} pointerEvents="box-none" style={[styles.foot, { bottom: screen.foot }, lift]}>
            {other && !typed && (
              <Animated.View key={other.title} entering={fadeIn(260)} exiting={fadeOut(120)}>
                <Other title={other.title} disabled={deciding} onPress={other.do} />
              </Animated.View>
            )}
            <Animated.View layout={still ? undefined : LinearTransition.duration(300).easing(ease)} style={styles.main}>
              <GoButton kind={title} title={title} hushed={skips} disabled={deciding} onPress={main} />
            </Animated.View>
          </Animated.View>
        )}
      </Animated.View>

      {welcome && (
        <Welcome
          key="welcome"
          shown={at === null}
          onStart={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onward(null);
          }}
          onSignIn={() => {
            setFailed(null);
            setSigning(true);
          }}
          onGone={() => setWelcome(false)}
        />
      )}
      <Night value>
        <TabSheet visible={signing} onClose={() => !busy && setSigning(false)} title="Sign In" detail="Your workouts come back to this phone.">
          <View style={styles.sheet}>
            <SignInButtons busy={busy} failed={failed} onPress={continueWith} />
          </View>
        </TabSheet>
      </Night>
      <ProteinSum visible={why} onClose={() => setWhy(false)} goal={goal} kg={kg} cm={answers.cm} unit={unit} />
      {confirmSheet}
    </View>
  );
}

/** Out of sight: what's in it is only made ready. */
function Ahead({ children }: { children: React.ReactNode }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.ahead}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, overflow: 'hidden' },
  corner: { transformOrigin: '0% 0%' },
  pressed: { opacity: 0.55 },
  // Not to be seen, as the name stands on the bar: Android would take 'transparent' for no colour at all, and draw it black.
  input: { position: 'absolute', color: '#00000001', backgroundColor: 'transparent', fontSize: 40, textAlign: 'center', padding: 0 },
  sides: { position: 'absolute', left: SIDE, right: SIDE, flexDirection: 'row', justifyContent: 'space-between' },
  pad: { position: 'absolute', left: SIDE, right: SIDE, paddingTop: 14 },
  bell: { position: 'absolute', left: 14, right: 14 },
  note: { position: 'absolute', left: SIDE, right: SIDE, alignItems: 'center' },
  why: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4 },
  said: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  strong: { fontWeight: '600' },
  every: { position: 'absolute', left: SIDE, right: SIDE },
  colorName: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  save: { position: 'absolute', left: SIDE, right: SIDE },
  later: { position: 'absolute', right: 8 },
  laterTouch: { height: 44, paddingHorizontal: 12, justifyContent: 'center' },
  counts: { position: 'absolute', left: SIDE, right: SIDE, flexDirection: 'row' },
  count: { flex: 1, alignItems: 'center' },
  counted: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.84, fontVariant: ['tabular-nums'] },
  countedName: { fontSize: 15, lineHeight: 20 },
  foot: { position: 'absolute', left: SIDE, right: SIDE, flexDirection: 'row', gap: 12 },
  main: { flex: 1 },
  sheet: { paddingTop: 22 },
  // Not none at all: iOS stops for a second when a canvas is drawn where it can't be seen.
  ahead: { position: 'absolute', left: 0, right: 0, top: 0, height: 80, opacity: 0.004 },
});
