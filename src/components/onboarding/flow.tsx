import { Canvas, Picture } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, BackHandler, Keyboard, StyleSheet, useWindowDimensions, View, type TextInput } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedRef, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand-mark';
import { useConfirm } from '@/components/confirm';
import { stepGoals } from '@/components/goal-rows';
import { Night, usePaper } from '@/components/one/paper';
import { does } from '@/components/tabs/today-hero';
import { Compare } from '@/components/plus/compare';
import { Offer } from '@/components/plus/offer';
import { useSignInSheet, type Why } from '@/components/plus/sign-in';
import { useReel } from '@/components/plus/use-reel';
import { useShop } from '@/components/plus/use-shop';
import { Yours } from '@/components/plus/yours';
import { hour12, TimeSheet } from '@/components/time-sheet';
import { accents } from '@/constants/accents';
import { getSchedule } from '@/db/schedule';
import { getSettings, setUnit, updateSetting, type Settings } from '@/db/settings';
import { hasNone, saveAnswers } from '@/db/starter';
import { trainingGoals, type Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import { useQuery } from '@/db/use-query';
import { abandonSignIn, canSignIn, finishSignIn, requestSync, signIn, signInError, signOut, type PendingSignIn } from '@/lib/account';
import { askHealth, canAskHealth } from '@/lib/ask-health';
import { readWorkoutFile, type ReadResult } from '@/lib/csv-columns';
import { pressKey, startEntry, type Entry, type Key } from '@/lib/keypad';
import { trainingGoalLabel, withoutEquipment } from '@/lib/labels';
import { fadeIn, fadeOut } from '@/lib/motion';
import { TAKES } from '@/lib/onboarding/change';
import {
  answersOf,
  bodyOf,
  choicesFor,
  giveDay,
  inTall,
  inUnit,
  knownOf,
  markOf,
  newFacts,
  opened,
  passes,
  saysOf,
  tapDay,
  told,
  turnDay,
  turnTell,
  turnedTo,
  typedTo,
  type Facts,
} from '@/lib/onboarding/facts';
import { EDGE, GO, heldOf, pageOf, spotOf, todayOf } from '@/lib/onboarding/layout';
import { plain, type Place } from '@/lib/onboarding/pieces';
import { firstToday, planFor, weekOf, type Gear, type Years } from '@/lib/onboarding/plan';
import { writtenAt, type Dial } from '@/lib/onboarding/run';
import { yours } from '@/lib/onboarding/plus';
import { endsOf, figureOf, paints, showOf, turnedOf } from '@/lib/onboarding/show';
import { after, before, steps, stepsFor, type Step } from '@/lib/onboarding/steps';
import { pickedWorkoutFile, pickWorkoutFile } from '@/lib/pick-workout-file';
import { refreshPlus } from '@/lib/plus';
import { proteinSum } from '@/lib/protein';
import { formatReminderTime, type ReminderTime } from '@/lib/reminder-times';
import { splash } from '@/lib/splash';
import { hasData, type Provider } from '@/lib/sync-protocol';
import { firstNames, greetingFor, helloAt } from '@/lib/today';
import { fromDisplayWater, toDisplayWater, toDisplayWeight, waterGoals, waterUnit } from '@/lib/units';
import { askForReminders } from '@/lib/water-reminders';
import { tabBar } from '@/lib/window-insets';

import { arrive, done, wants } from './arrival';
import { roomFor } from './figures';
import { Foot } from './foot';
import { Head } from './head';
import { Ask, Leaf, Said, TEXT_SCALE } from './leaf';
import { Agrees, Held, Ways } from './pages/account';
import { Color } from './pages/color';
import { Daily, type Row } from './pages/daily';
import { Days } from './pages/days';
import { Health } from './pages/health';
import { Measure, Units } from './pages/measure';
import { Gliding, Name } from './pages/name';
import { Protein } from './pages/protein';
import { Answers, type Answer } from './pages/question';
import { Tells, type Tell } from './pages/tells';
import { Today, Works, type First } from './pages/today';
import { Corner, Welcome } from './pages/welcome';
import { ProteinSum } from './protein-sum';
import { PiecesView } from './stage/pieces-view';
import { useKeyboard } from './use-keyboard';
import { useRun, type Heard } from './use-run';
import { useSwipe } from './use-swipe';

const questions: Record<Exclude<Step, 'welcome' | 'today'>, string> = {
  signin: 'Sign In',
  goal: 'What are you training for?',
  years: 'How long have you lifted?',
  gear: 'What do you train with?',
  days: 'Which days do you train?',
  health: process.env.EXPO_OS === 'ios' ? 'Fill in from Apple Health?' : 'Use Health Connect?',
  weight: 'What do you weigh?',
  height: 'How tall are you?',
  protein: 'Your daily protein',
  daily: 'Every day',
  tells: 'What should we tell you?',
  color: 'Pick a color',
  save: 'Save your workouts',
  back: 'Welcome Back',
  plus: 'Wellstead Plus',
  yours: 'Plus is yours',
  name: 'What’s your name?',
};
const goals = trainingGoals.map((goal) => ({ value: goal, title: trainingGoalLabel[goal] }));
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
const IMPORTS = 'Import from another app';

/** Taps this soon after a page was gone to were meant for the one before, and all the more so where they'd ask the phone or an account for something. */
const SAME = 300;
const ASKS = 600;
/** A dial turns itself to what Health says once its page is nearly there, over so long. */
const TURNS = { wait: 420, takes: 1100 };
/** The heart beats once the phone's own page has gone from over it, and they go on when it has. */
const BEATS = { after: 300, takes: 1050 };
/**
 * Today's first screen is put together unseen, this long after the page before it has come to rest, or later where that has
 * a keyboard or a list still coming: it takes the phone a moment, which would be seen in anything that moves. Where they've
 * to wait on that page anyway, it's done with that: so long is enough, and so long with what an account holds to read first.
 */
const LAYS = { after: 300, late: 700 };
const LAID = { made: 450, read: 700 };
/**
 * Then its button takes over from the one that was there, and the app from all of it. Where it couldn't be made before,
 * it comes up first: so long till its button is there, and so long till all of it is.
 */
const HANDS = { made: [0, 30], comes: [400, 900] } as const;
/** Today takes over from it by then, whatever's known. */
const KEPT_BY = 4000;
/** An account's workouts are waited for this long, and then Today fills up with them; and whether it has Plus, so long. */
const FETCHES = 2500;
const HEARS = 1500;
/** Nothing to draw on by then: the page does without. */
const DRAWN_BY = 1500;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The pages someone can sign in from. */
type SignsIn = 'signin' | 'save' | 'plus';
/** How large the logo is where the pieces can't be drawn. */
const MARK = 220;

/** The nearest of `options`, which rise, a step on from it that `way`. */
function next(options: number[], value: number, way: 1 | -1): number {
  const at = options.reduce((best, option, i) => (Math.abs(option - value) < Math.abs(options[best] - value) ? i : best), 0);
  return options[Math.min(options.length - 1, Math.max(0, at + way))];
}

/** A file of workouts they chose, and what there is to say of it. */
type Import = { name: string; says: string; found: boolean };
function importOf(name: string, read: ReadResult): Import {
  switch (read.type) {
    case 'parsed': {
      const count = read.file.workouts.length;
      return { name, says: `${count.toLocaleString()} ${count === 1 ? 'Workout' : 'Workouts'}`, found: true };
    }
    // Which column is which is asked as it's brought in.
    case 'columns':
      return { name, says: name || 'File Chosen', found: true };
    case 'unsupported':
      return { name, says: `Can’t Read ${read.app} Exports Yet`, found: false };
    case 'empty':
      return { name, says: 'No Workouts in This File', found: false };
  }
}

type Props = {
  settings: Settings;
  /** Someone who left before the last question may be signed in already. */
  signedIn: boolean;
  size: { width: number; height: number };
  /** It opens as the splash screen is, which is still over it. */
  fromSplash: boolean;
  /** Its first picture is there. */
  onShown: () => void;
  /** It has all of Today's first screen, and nothing on it moves any more. */
  onHome: () => void;
};

/** Every page of onboarding, and the one set of pieces that makes each one's picture. */
export function Flow({ settings, signedIn, size: { width, height }, fromSplash, onShown, onHome }: Props) {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  // The phone's own: the pages are by night whatever it is, and Today isn't.
  const day = usePaper();
  const keyboard = useKeyboard(insets.bottom);
  const still = useReducedMotion();

  // ---- What they've said
  const [facts, setFacts] = useState(() => newFacts(settings, (new Date().getDay() + 6) % 7, signedIn));
  /** The newest of it, for what takes its time. A dial that's turning is ahead of what's shown. */
  const factsRef = useRef(facts);
  const know = (some: Partial<Facts>) => {
    factsRef.current = { ...factsRef.current, ...some };
    setFacts(factsRef.current);
    return factsRef.current;
  };
  const [healthy, setHealthy] = useState(false);
  useEffect(() => {
    canAskHealth().then(setHealthy, () => {});
  }, []);
  const shop = useShop();
  const phone = { healthy, signsIn: canSignIn, sells: !!shop.products };
  /** The newest of that too: the store may say while they sign in. */
  const phoneRef = useRef(phone);
  useEffect(() => {
    phoneRef.current = phone;
  });
  const known = knownOf(facts, phone);
  const [imports, setImports] = useState<Import | null>(null);

  // ---- Where they are
  const [{ at, was, rests }, setOn] = useState<{ at: Step; was: Step | null; rests: boolean }>({ at: 'welcome', was: null, rests: !fromSplash });
  const atRef = useRef<Step>('welcome');
  const [busy, setBusy] = useState<Provider | 'asks' | 'restores' | 'starts' | Why | null>(null);
  /** On their way out of here: with what they've said, or with what their account has. */
  const [goes, setGoes] = useState<'answers' | 'account' | null>(null);
  /** Today's first screen has been put together: before they went on to it, or after. Then its own button is there, and all of it. */
  const [laid, setLaid] = useState<'before' | 'after' | null>(null);
  const [handed, setHanded] = useState(false);
  const [entered, setEntered] = useState(false);
  /** It's all kept, and what Today has for them since. */
  const [kept, setKept] = useState(false);
  const [hers, setHers] = useState<First>();
  const [failed, setFailed] = useState<string | null>(null);
  /** A sign-in the server has accepted for an account with data, until they say what becomes of it, and where it was asked for. */
  const [returning, setReturning] = useState<{ pending: PendingSignIn; provider: Provider; from: SignsIn } | null>(null);
  /** They signed in on the way, so there was a page for it. */
  const [saved, setSaved] = useState(false);
  const [confirm, confirmSheet] = useConfirm();
  const [askSignIn, signInSheet] = useSignInSheet();
  const [comparing, setComparing] = useState(false);
  // An account they were signed in to all along can have Plus. One they sign in to on the way there is asked first.
  const plus = !!shop.status?.plus;
  const hear = useEffectEvent(() => {
    if (factsRef.current.plus === null && atRef.current !== 'plus') know({ plus: 'has' });
  });
  useEffect(() => {
    if (plus) hear();
  }, [plus]);

  // ---- What's drawn
  const text = Math.min(TEXT_SCALE, fontScale);
  const page = useMemo(() => pageOf(width, height, insets, text), [width, height, insets, text]);
  const typedPage = useMemo(() => pageOf(width, height, insets, text, keyboard.tall), [width, height, insets, text, keyboard.tall]);
  const pages = useMemo(() => ({ splash: plain(splash.color), today: plain(day.page) }), [day.page]);
  const around = { insets, bar: tabBar(insets.bottom), typed: typedPage, single: shop.plans.length === 1 };
  const spotAt = (place: Place, of: Facts) => spotOf(place, page, { ...around, weighed: of.weighed, typing: of.typed !== null });
  const showAt = (place: Place, of: Facts) => showOf(place, of, spotAt(place, of), { paint: paints(of.accent), pages });
  const { size: tall, top: over } = page.figure;
  const room = roomFor(tall);
  const stand = useMemo(() => ({ x: page.side - 3, foot: roomFor(tall).over, size: tall, text }), [page.side, tall, text]);
  const [first] = useState(() => ({ show: showAt(fromSplash ? 'splash' : 'welcome', facts), turned: turnedOf(facts) }));
  const [hardest] = useState(() => [showAt('days', facts), showAt('health', facts)] as const);

  /** Whether there's anything to draw the pieces on: null till it's known. */
  const [drawn, setDrawn] = useState<boolean | null>(null);
  /** The first picture's there, or won't be. */
  const [begun, setBegun] = useState(false);
  const run = useRun(first, stand, width, (heard: Heard) => {
    switch (heard.what) {
      case 'shown':
        return setBegun(true);
      case 'settled':
        // One that a finger let go of is back where it was.
        if (heard.on === 'splash') return;
        atRef.current = heard.on;
        return setOn({ at: heard.on, was: null, rests: true });
      case 'mark':
        factsRef.current = { ...factsRef.current, ...turnedTo(heard.dial, heard.at, factsRef.current) };
        // Only there does anything beside the number follow it.
        if (heard.dial === 'protein') setFacts(factsRef.current);
        return;
      case 'rest':
        return setFacts(factsRef.current);
    }
  });
  const free = (after = SAME) => busy === null && !goes && run.since() > after;

  const begin = useEffectEvent(() => {
    onShown();
    if (fromSplash) run.go(showAt('welcome', factsRef.current), turnedOf(factsRef.current));
  });
  useEffect(() => {
    if (begun) begin();
  }, [begun]);
  useEffect(() => {
    const timer = setTimeout(() => setBegun(true), DRAWN_BY);
    return () => clearTimeout(timer);
  }, []);

  // Laid out anew, everything's there at once. A keyboard that isn't as tall as thought takes the line on it along.
  const lay = useEffectEvent(() => begun && run.answer(showAt(atRef.current, factsRef.current), 0));
  useEffect(() => {
    lay();
  }, [page, day.page]);
  const raise = useEffectEvent(() => atRef.current === 'name' && run.answer(showAt('name', factsRef.current), TAKES.small));
  useEffect(() => {
    raise();
  }, [keyboard.tall]);

  // ---- Going through it
  /** On to a page. `held`, a finger takes it there. */
  const go = (to: Step, some: Partial<Facts> = {}, held = false) => {
    // What's put together for Today goes with the page that's next to it.
    if (to !== 'today' && atRef.current !== 'today') setLaid(null);
    const last = { ...factsRef.current, ...some, typed: null };
    const now = know(opened(to, last, settings.training_goal, still));
    if (atRef.current !== to) setOn({ at: to, was: atRef.current, rests: false });
    atRef.current = to;
    setFailed(null);
    Keyboard.dismiss();
    // What Health said is turned to, from where the dial stood.
    const turns = (to === 'weight' || to === 'height') && last.said !== now.said;
    run.go(showAt(to, now), turnedOf(turns ? last : now), held);
    if (turns) run.turnTo(to, turnedOf(now)[to], TURNS.wait, TURNS.takes);
  };

  /** On from a page, whatever's next for them: past the last it's kept, and they're at Today. */
  const onward = (from: Step, held = false) => {
    const to = after(from, knownOf(factsRef.current, phoneRef.current));
    if (to === 'today') finish(from);
    else go(to, {}, held);
  };

  const [hello, setHello] = useState(() => helloAt(new Date().getHours()));
  const finish = (from: Step, of: 'answers' | 'account' = 'answers') => {
    const last = answersOf(factsRef.current);
    const keep = async () => {
      if (of === 'answers') await saveAnswers(db, last);
      await updateSetting(db, 'onboarded', true);
    };
    setHello(helloAt(new Date().getHours()));
    setGoes(of);
    setHanded(false);
    setEntered(false);
    arrive();
    go('today');
    keep().then(
      () => {
        setKept(true);
        if (imports?.found) wants({ imports: imports.name });
      },
      () => {
        // Still here, to try again.
        done();
        setGoes(null);
        setKept(false);
        setHers(undefined);
        setLaid(null);
        go(from);
        setFailed('Couldn’t Save. Try Again.');
      },
    );
  };

  // ---- What's typed over a dial
  const [entry, setEntry] = useState<Entry>({ text: '', fresh: true });
  const field = at === 'weight' ? 'weight' : 'reps';
  const startTyping = () => {
    if (!free()) return;
    Haptics.selectionAsync();
    const { kg, unit, grams } = factsRef.current;
    const started = startEntry(field, at === 'weight' ? writtenAt('weight', markOf.weight(kg, unit), unit, true) : String(grams));
    setEntry(started);
    const now = know({ typed: started.text });
    run.answer(showAt(at, now), TAKES.answer, turnedOf(now), true);
  };
  const stopTyping = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const now = know({ typed: null });
    run.answer(showAt(at, now), TAKES.answer, turnedOf(now), true);
  };
  const press = (key: Key) => {
    if (at !== 'weight' && at !== 'protein') return;
    // A weight goes to the tenth.
    if (!entry.fresh && key !== 'back' && /\.\d$/.test(entry.text)) return;
    const typed = pressKey(field, entry, key);
    setEntry(typed);
    const now = know(typedTo(at, typed.text, factsRef.current));
    run.restate(showAt(at, now));
    run.putOn(at, turnedOf(now)[at]);
  };

  // ---- And back
  // What's bought isn't gone back on.
  const backs = at !== 'welcome' && at !== 'yours' && at !== 'today';
  const goBack = (held = false) => {
    if (facts.typed !== null) return stopTyping();
    if (!free() || !backs) return;
    if (at === 'back' && returning) {
      // Backing out of the choice is backing out of the sign-in: nothing was touched.
      abandonSignIn(returning.pending);
      return go(returning.from);
    }
    go(before(at, known), {}, held);
  };
  const hardwareBack = useEffectEvent(() => {
    if (at === 'welcome') return false;
    goBack();
    return true;
  });
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => hardwareBack());
    return () => back.remove();
  }, []);

  const clear = useMemo(() => heldOf(at, page, facts.weighed ? 3 : 2), [at, page, facts.weighed]);
  const swipe = useSwipe(run.finger, {
    // Not by the page alone: one that's taken back to the first has a finger on it yet.
    enabled: at !== 'back' && busy === null && !goes && facts.typed === null,
    clear,
    onSwipe: (way) => {
      if (way < 0) goBack(true);
      else if (free() && passes(at, facts)) onward(at, true);
    },
  });

  /** The page waits while it's at something that can fail. */
  const during = async (what: NonNullable<typeof busy>, task: () => Promise<void>, fails: (error: unknown) => unknown) => {
    setBusy(what);
    await task().catch(fails);
    setBusy(null);
  };

  // ---- What the phone's asked for
  const connect = async () => {
    setBusy('asks');
    const body = await askHealth(db).catch(() => null);
    if (body) {
      const now = know({ health: true, said: bodyOf(body) });
      await wait(BEATS.after);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      run.answer(showAt('health', now), TAKES.answer);
      run.beat();
      await wait(BEATS.takes);
    }
    setBusy(null);
    onward('health');
  };
  const allow = async () => {
    setBusy('asks');
    const allowed = await askForReminders().catch(() => false);
    setBusy(null);
    // From the phone's own settings they come back to this page, and can go on from it.
    if (allowed === null) return;
    know({ allowed });
    onward('tells');
  };
  const importFrom = () => {
    if (!free()) return;
    void during(
      'asks',
      async () => {
        const file = await pickWorkoutFile();
        if (file) setImports(importOf(file.name, readWorkoutFile(await pickedWorkoutFile().text(), factsRef.current.unit)));
      },
      () => setImports({ name: '', says: 'Can’t Open This File', found: false }),
    );
  };

  // ---- Signing in: at either end, or to buy Plus
  /** Someone new to an account: from the first page they go on to the questions, from the last to what's left, and from Plus nowhere. */
  const startNew = async (pending: PendingSignIn, provider: Provider, from: SignsIn, keep?: 'phone') => {
    await finishSignIn(db, pending, keep);
    const given = pending.profile.given_name ?? '';
    const { name, gave } = factsRef.current;
    const typed = name.trim();
    const theirs = (typed !== gave && typed) || given;
    // Apple says it only once, and they may leave before the end.
    if (provider === 'apple' && given !== '' && !(await getSettings(db)).name) await updateSetting(db, 'name', given);
    know({ name: theirs, gave: typed === theirs ? '' : given, signed: true, named: theirs !== '' });
    if (from !== 'signin') {
      setSaved(true);
      const has = await Promise.race([refreshPlus(), wait(HEARS).then(() => null)]);
      if (has?.plus) know({ plus: 'has' });
    }
    if (from === 'plus') return;
    if (after(from, knownOf(factsRef.current, phoneRef.current)) === 'today') {
      setLaid((is) => is ?? 'before');
      await wait(LAID.made);
    }
    onward(from);
  };

  /** Signs in from a page. Someone coming back sees what the account holds first, and says whether to carry on with it. */
  const enter = async (provider: Provider, from: SignsIn) => {
    // Signing in again: the account they came with wasn't the one they meant. What they've set since is theirs all the same.
    if (factsRef.current.signed) {
      await signOut(db, { discard: true });
      const { unit, accent, water, steps } = know({ signed: false, named: false, plus: null });
      await setUnit(db, unit);
      await updateSetting(db, 'accent', accent);
      await updateSetting(db, 'water_goal_ml', water);
      await updateSetting(db, 'step_goal', steps);
    }
    const pending = await signIn(db, provider);
    if (!pending) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (hasData(pending.data)) {
      setReturning({ pending, provider, from });
      go('back');
    } else await startNew(pending, provider, from);
  };

  const continueWith = (provider: Provider) => {
    if (!free(ASKS)) return;
    setFailed(null);
    void during(provider, () => enter(provider, at === 'save' ? 'save' : 'signin'), (error) => setFailed(signInError(error)));
  };

  /** Buys Plus, or finds what they've bought before. It's kept with an account, so they sign in to one first. */
  const getPlus = async (why: Why) => {
    if (!free(ASKS)) return;
    const way = factsRef.current.signed ? null : await askSignIn(why);
    if (!way && !factsRef.current.signed) return;
    void during(
      why,
      async () => {
        if (way) await enter(way, 'plus');
        if (!factsRef.current.signed || atRef.current !== 'plus') return;
        // The account can have it already.
        const has = factsRef.current.plus !== null || (!way && plus);
        if (has || (await (why === 'buys' ? shop.buy() : shop.restore()))) go('yours', { plus: 'bought' });
      },
      (error) => confirm({ title: signInError(error), action: 'OK', destructive: false, cancel: false }),
    );
  };

  const decide = (what: 'restores' | 'starts', task: () => Promise<void>) => {
    setFailed(null);
    void during(what, task, (error) => setFailed(signInError(error)));
  };
  const restore = () => {
    if (!returning) return;
    const { pending } = returning;
    decide('restores', async () => {
      await finishSignIn(db, pending);
      await Promise.race([requestSync(db), wait(FETCHES)]);
      // Today is put together from what it holds while nothing moves, and they go there in its color, to its week.
      const [{ accent }, planned] = await Promise.all([getSettings(db), getSchedule(db)]);
      know({ accent, days: planned.size > 0 ? [...planned.keys()].map((day) => (day + 6) % 7) : [0, 1, 2, 3, 4, 5, 6] });
      setGoes('account');
      setKept(true);
      await wait(LAID.read);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      finish('back', 'account');
    });
  };
  const startFresh = async () => {
    if (!returning || !(await confirm({ title: 'Delete your account’s data?', action: 'Delete' }))) return;
    const { pending, provider, from } = returning;
    decide('starts', async () => {
      await startNew(pending, provider, from, 'phone');
      // Back to where they were about to buy it.
      if (from === 'plus') go('plus');
    });
  };

  // ---- What's turned a step at a time
  const nudge = (dial: Dial, on: Step, way: 1 | -1) => {
    const now = turnedOf(factsRef.current)[dial];
    const { least, most } = endsOf(factsRef.current)[dial];
    const mark = Math.min(most, Math.max(least, way > 0 ? Math.floor(now + 1e-6) + 1 : Math.ceil(now - 1e-6) - 1));
    if (mark === now) return;
    Haptics.selectionAsync();
    run.answer(showAt(on, know(turnedTo(dial, mark, factsRef.current))), TAKES.small, { [dial]: mark });
  };
  // ---- Answers
  const tell = (some: Partial<Facts>, takes = TAKES.answer) => run.answer(showAt(at, know(some)), takes);
  const changeUnit = async (unit: Unit) => {
    const now = know(inUnit(unit, factsRef.current));
    run.answer(showAt('weight', now), TAKES.small, turnedOf(now), true);
    await setUnit(db, unit);
    know({ water: (await getSettings(db)).water_goal_ml });
  };
  const changeTall = (tall: Facts['tall']) => {
    const now = know(inTall(tall, factsRef.current));
    run.answer(showAt('height', now), TAKES.small, turnedOf(now), true);
  };
  const [timing, setTiming] = useState<{ open: boolean; of: 0 | 1 }>({ open: false, of: 0 });
  const [why, setWhy] = useState(false);
  const show = useReel({
    here: at === 'plus',
    on: at === 'plus' && rests && busy === null && !goes && !comparing,
    round: true,
    feature: facts.feature,
    acts: facts.acts,
    onShow: tell,
  });

  const main = () => {
    if (facts.typed !== null) return stopTyping();
    const asks = at === 'health' && !facts.health ? connect : at === 'tells' && told(facts).some(Boolean) && facts.allowed === null ? allow : null;
    if (!free(asks || at === 'back' ? ASKS : SAME)) return;
    if (at === 'back') return restore();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (at === 'plus') return void getPlus('buys');
    if (asks) void asks();
    else onward(at);
  };
  const other = () => {
    if (!free()) return;
    if (at === 'back') void startFresh();
    else onward(at);
  };

  // ---- Today
  const plan = useMemo(
    () => planFor({ goal: facts.goal, years: facts.years, gear: facts.gear, days: [...facts.days], week: facts.week }, (facts.today + 1) % 7),
    [facts.goal, facts.years, facts.gear, facts.days, facts.week, facts.today],
  );
  const week = useMemo(() => weekOf(plan), [plan]);
  /** What that will be, before it's kept: there's only their plan to go by. */
  const theirs = useMemo<First>(
    () => ({
      hero: firstToday(plan),
      // They haven't trained yet, and its days start on Sunday.
      week: { workouts: week.map(() => null), planned: new Set(facts.days.map((day) => (day + 1) % 7)) },
    }),
    [plan, week, facts.days],
  );
  const blank = useQuery(hasNone, [], { live: false });
  const shows = laid === null ? undefined : (hers ?? (blank && goes !== 'account' ? theirs : undefined));
  const nears = goes === 'account' ? hers !== undefined : after(at, known) === 'today';
  useEffect(() => {
    if (!rests || !nears) return;
    const wait = goes ? 0 : at === 'name' || at === 'yours' ? LAYS.late : LAYS.after;
    const timer = setTimeout(() => setLaid((is) => is ?? (at === 'today' ? 'after' : 'before')), wait);
    return () => clearTimeout(timer);
  }, [rests, nears, at, goes]);

  const who = useAnimatedRef<Animated.View>();
  const there = shows !== undefined && at === 'today' && rests;
  const late = laid === 'after';
  useEffect(() => {
    if (!there) return;
    const [button, all] = late ? HANDS.comes : HANDS.made;
    const timers = [setTimeout(() => setHanded(true), button), setTimeout(() => setEntered(true), all)];
    return () => timers.forEach(clearTimeout);
  }, [there, late]);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!kept) return;
    const timer = setTimeout(() => setWaited(true), KEPT_BY);
    return () => clearTimeout(timer);
  }, [kept]);
  const home = useEffectEvent(onHome);
  const arrives = at === 'today' && rests && ((entered && hers !== undefined) || waited);
  useEffect(() => {
    if (arrives) home();
  }, [arrives]);

  const input = useRef<ComponentRef<typeof TextInput>>(null);
  // Once nothing moves: the phone stops for a moment to load its keyboard.
  const named = at === 'name' && rests;
  useEffect(() => {
    if (named) input.current?.focus();
  }, [named]);
  const question = at === 'welcome' || at === 'today' ? null : questions[at];
  useEffect(() => {
    if (question) AccessibilityInfo.announceForAccessibility(question);
  }, [question]);

  // ---- The pages
  const weight = `${writtenAt('weight', markOf.weight(facts.kg, facts.unit), facts.unit, true)} ${facts.unit}`;
  const height_ = `${writtenAt('height', markOf.height(facts.cm, facts.tall), facts.tall)}${facts.tall === 'cm' ? ' cm' : ''}`;
  const sum = proteinSum(facts.goal ?? settings.training_goal, facts.kg, facts.measured ? facts.cm : null);
  const water = waterUnit(facts.unit);
  const shownWater = toDisplayWater(facts.water, facts.unit);

  const rows = (): Row[] => [
    ...(facts.weighed ? [{ name: 'Protein', figure: String(facts.grams), unit: 'g', onStep: (way: 1 | -1) => nudge('protein', 'daily', way) }] : []),
    {
      name: 'Water',
      figure: shownWater.toLocaleString(),
      unit: water,
      onStep: (way) => {
        const ml = fromDisplayWater(next(waterGoals[water], toDisplayWater(factsRef.current.water, facts.unit), way), facts.unit);
        Haptics.selectionAsync();
        tell({ water: ml }, TAKES.small);
        updateSetting(db, 'water_goal_ml', ml);
      },
    },
    {
      name: 'Steps',
      figure: facts.steps.toLocaleString(),
      onStep: (way) => {
        const steps = next(stepGoals, factsRef.current.steps, way);
        Haptics.selectionAsync();
        tell({ steps }, TAKES.small);
        updateSetting(db, 'step_goal', steps);
      },
    },
  ];

  const messages = (): Tell[] => {
    const [lift] = plan.templates[plan.schedule[0].template].exercises;
    const next = Array.from({ length: 7 }, (_, i) => week[(facts.today + 1 + i) % 7]).find((on) => on !== null)!;
    const letters = Math.floor(26 / text);
    const wanted = told(facts);
    const onChange = (i: number) => (on: boolean) => tell(turnTell(factsRef.current, i, on), TAKES.small);
    const when = (of: 0 | 1) => ({ when: formatReminderTime(facts.times[of], hour12), onWhen: () => setTiming({ open: true, of }) });
    const said = [
      { when: 'During a workout', title: 'Rest over', text: `${withoutEquipment(lift.name)} · Set 2 of ${lift.sets}` },
      { ...when(0), title: `Tomorrow: ${next.name}`, text: firstNames(next.exercises.map(({ name }) => withoutEquipment(name)), 2, letters) },
      { ...when(1), title: 'Protein', text: `Did you reach ${facts.grams} g today?` },
    ];
    return wanted.map((on, i) => ({ ...said[i], on, onChange: onChange(i) }));
  };

  const content = (step: Step) => {
    if (step === 'welcome') return <Welcome page={page} onSignIn={() => free() && go('signin')} />;
    if (step === 'today') return null;
    const spot = spotAt(step, facts);
    const ask = (room?: number) => (
      <Ask page={page} room={room}>
        {questions[step]}
      </Ask>
    );
    const figure = figureOf(step, facts);
    const said = <Said page={page}>{`${figure.text} ${figure.beside.replace('\n', ' ')}`.trim()}</Said>;
    const chooses = { page, label: questions[step] };
    switch (step) {
      case 'goal':
        return (
          <>
            {ask()}
            {said}
            <Answers {...chooses} options={goals} value={facts.goal} onChange={(goal) => tell({ goal })} />
          </>
        );
      case 'years':
        return (
          <>
            {ask()}
            {said}
            <Answers
              {...chooses}
              options={years}
              value={facts.years}
              onChange={(years) => tell({ years })}
              imports={{ title: imports?.says ?? IMPORTS, found: imports?.found ?? false, onPress: importFrom }}
            />
          </>
        );
      case 'gear':
        return (
          <>
            {ask()}
            {said}
            <Answers {...chooses} options={gears} value={facts.gear} onChange={(gear) => tell({ gear })} />
          </>
        );
      case 'days':
        return (
          <>
            {ask()}
            {said}
            <Days
              page={page}
              spot={spot}
              week={week}
              touched={facts.touched}
              choices={(day) => choicesFor(facts, day)}
              accent={accents[facts.accent].dark}
              onTap={(day) => tell(tapDay(factsRef.current, day), TAKES.small)}
              onTurn={(day) => tell(turnDay(factsRef.current, day), TAKES.small)}
              onGive={(day, kind) => tell(giveDay(factsRef.current, day, kind), TAKES.small)}
            />
          </>
        );
      case 'health':
        return (
          <>
            {ask()}
            <Health page={page} />
          </>
        );
      case 'weight':
        return (
          <>
            {ask(96)}
            <Measure
              page={page}
              spot={spotOf('weight', page, { ...around, weighed: true })}
              dial="weight"
              running={run}
              typing={facts.typed !== null}
              value={weight}
              onTurn={() => know({ weighed: true, known: false })}
              onAdjust={(way) => nudge('weight', 'weight', way)}
              onType={startTyping}
              onKey={press}
            />
            <Units page={page} options={['kg', 'lb'] as const} value={facts.unit} onChange={changeUnit} />
          </>
        );
      case 'height':
        return (
          <>
            {ask(96)}
            <Measure
              page={page}
              spot={spot}
              dial="height"
              running={run}
              typing={false}
              value={height_}
              onTurn={() => know({ measured: true })}
              onAdjust={(way) => nudge('height', 'height', way)}
            />
            <Units page={page} options={['cm', 'ft'] as const} value={facts.tall} onChange={changeTall} />
          </>
        );
      case 'protein':
        return (
          <>
            {ask()}
            <Protein
              page={page}
              spot={spotOf('protein', page, { ...around, weighed: true })}
              running={run}
              typing={facts.typed !== null}
              grams={facts.grams}
              rate={facts.grams / toDisplayWeight(sum.counted, facts.unit)}
              part={sum.over !== null}
              unit={facts.unit}
              onTurn={() => {}}
              onAdjust={(way) => nudge('protein', 'protein', way)}
              onType={startTyping}
              onKey={press}
              onWhy={() => setWhy(true)}
            />
          </>
        );
      case 'daily':
        return (
          <>
            {ask()}
            <Daily page={page} rows={rows()} />
          </>
        );
      case 'tells':
        return (
          <>
            {ask()}
            <Tells page={page} tells={messages()} accent={accents[facts.accent].gradient.left} />
          </>
        );
      case 'color':
        return (
          <>
            {ask()}
            <Color
              page={page}
              value={facts.accent}
              onChange={(accent) => {
                tell({ accent });
                updateSetting(db, 'accent', accent);
              }}
            />
          </>
        );
      case 'save':
      case 'signin':
        return (
          <>
            {ask(step === 'save' ? 88 : 0)}
            {step === 'save' && <Corner page={page} top={page.ask - 5} title="Not Now" disabled={busy !== null} onPress={() => free() && onward('save')} />}
            <Agrees page={page} failed={at === step ? failed : null} />
          </>
        );
      case 'back':
        return (
          <>
            {ask()}
            {returning && <Held page={page} data={returning.pending.data} failed={failed} />}
          </>
        );
      case 'plus':
        return (
          <>
            {ask(88)}
            <Corner page={page} top={page.ask - 5} title="Not Now" disabled={busy !== null} onPress={() => free() && onward('plus')} />
            <Offer
              page={page}
              spot={spot}
              drawn={drawn !== false}
              feature={facts.feature}
              acts={facts.acts}
              days={facts.days}
              onFeature={show}
              shop={shop}
              busy={busy !== null}
              restores={busy === 'finds'}
              onRestore={() => getPlus('finds')}
              onCompare={() => setComparing(true)}
            />
          </>
        );
      case 'yours':
        return shop.status && <Yours page={page} status={shop.status} products={shop.products} program={`Your ${facts.days.length}-day plan`} />;
      case 'name':
        return (
          <>
            {ask()}
            <Name key={facts.gave} page={typedPage} name={facts.name} glides={glides} words={run.words} input={input} onChange={(name) => know({ name })} onDone={main} />
          </>
        );
    }
  };

  // Those beside the one they're on are made while it's looked at, and nothing's made while anything moves. They're always in
  // one order: in another, the phone takes a page out and puts it back in as they go to the next.
  const mounted = new Set<Step>([at]);
  if (was) mounted.add(was);
  else if (rests) for (const near of [before(at, known), after(at, { ...known, weighed: true })]) mounted.add(near);
  if (goes === 'account') mounted.add('today');

  const says = at === 'plus' ? shop.says : saysOf(at, facts, imports?.found);
  const account = at === 'save' || at === 'signin';
  // Every page there could be, so the bars stay as they are when one's left out. Plus and what comes of buying it have one.
  const sells = shop.products !== null && (facts.plus !== 'has' || saved);
  const bars: Step[] = stepsFor({ ...known, weighed: true, saved: known.saved && !saved, sells, bought: false }).filter(
    (step) => step !== 'welcome' && step !== 'today',
  );

  const fit = todayOf(page, around);
  const opens = (shows ?? hers)?.hero.state;
  const act = opens ? does[opens] : goes === 'account' ? null : does.first;
  const greeting = greetingFor(opens === 'back' ? 'Welcome back' : hello, goes === 'account' ? settings.name : facts.name);
  // With less motion it goes out with its page, and Today comes with its own.
  const glides = !still && greeting.name !== '' && greeting.name === facts.name.trim();
  const mark = drawn === false && ['welcome', 'save', 'signin', 'back', 'color', 'yours'].includes(at) ? spotAt(at, facts) : null;
  const logo = at === 'yours' ? yours.logo : { x: 0, wide: MARK };

  return (
    <>
      <View style={[styles.stage, at === 'today' && { backgroundColor: day.page }]} />
      <PiecesView
        key={`${width} ${height}`}
        width={width}
        height={height}
        hardest={hardest}
        run={run.run}
        drawing={run.drawing}
        onReady={(is) => {
          setDrawn(is);
          if (!is) setBegun(true);
        }}
      />
      <Night value>
        <GestureDetector gesture={swipe}>
          <View pointerEvents={goes ? 'none' : 'auto'} style={StyleSheet.absoluteFill}>
            <Animated.View pointerEvents="none" style={[styles.shade, { opacity: at === 'today' ? 0 : 1 }]} />
            {mark && (
              <Animated.View
                entering={fadeIn(300)}
                exiting={fadeOut(200)}
                pointerEvents="none"
                style={[styles.mark, { left: mark.x + (logo.x - logo.wide / 2) * mark.k, top: mark.y - 0.3 * logo.wide * mark.k }]}>
                <BrandMark size={logo.wide * mark.k} color={at === 'color' ? accents[facts.accent].dark : '#FFFFFF'} />
              </Animated.View>
            )}
            <Canvas pointerEvents="none" style={[styles.number, { top: over, height: room.over + room.under }]}>
              <Picture picture={run.number} />
            </Canvas>
            {steps.map(
              (step) =>
                step !== 'today' &&
                mounted.has(step) && (
                  <Leaf key={step} step={step} here={step === at} words={run.words} draws={step === 'weight' || step === 'height'}>
                    {content(step)}
                  </Leaf>
                ),
            )}
            <Head page={page} count={bars.length} at={bars.indexOf(at === 'yours' ? 'plus' : at)} back={backs && busy === null} onBack={() => goBack()} />
            <Foot
              page={page}
              keyboard={keyboard.info}
              says={at === 'today' ? { title: act?.title ?? '', quiet: act?.calm } : (says ?? { title: '' })}
              home={at === 'today' ? { top: fit.buttons, left: EDGE, width: width - 2 * EDGE - (act?.swaps ? 12 + GO : 0), day: !day.dark, handed } : null}
              covered={account}
              busy={busy === 'restores' || busy === 'buys' ? 'main' : busy === 'starts' || busy === 'finds' ? 'other' : null}
              failed={account || at === 'back' ? null : failed}
              onPress={main}
              onOther={other}
            />
            {canSignIn && (
              <Ways page={page} shown={account} busy={busy === 'google' || busy === 'apple' ? busy : null} onPress={continueWith} />
            )}
          </View>
        </GestureDetector>
      </Night>

      {mounted.has('today') && (
        <Today
          greeting={greeting}
          first={shows}
          fit={fit}
          top={insets.top}
          words={run.words}
          on={at === 'today'}
          here={at === 'today' && !imports?.found}
          glides={glides}
          who={who}
          onButton={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            wants('start');
          }}
          onSwap={() => wants('choose')}
        />
      )}
      {glides && (at === 'name' || (at === 'today' && was === 'name')) && (
        <Night value>
          <Gliding page={typedPage} name={facts.name.trim()} who={who} ink={day.ink} words={run.words} />
        </Night>
      )}
      {kept && <Works onFirst={setHers} />}

      <Night value>
        <TimeSheet
          visible={timing.open}
          onClose={() => setTiming((is) => ({ ...is, open: false }))}
          title={timing.of === 0 ? 'Tomorrow’s Workout' : 'Protein'}
          time={facts.times[timing.of]}
          onDone={(time: ReminderTime) => know({ times: timing.of === 0 ? [time, facts.times[1]] : [facts.times[0], time] })}
        />
        <ProteinSum
          visible={why}
          onClose={() => setWhy(false)}
          goal={facts.goal ?? settings.training_goal}
          kg={facts.kg}
          cm={facts.measured ? facts.cm : null}
          unit={facts.unit}
        />
        <Compare visible={comparing} onClose={() => setComparing(false)} />
        {signInSheet}
        {confirmSheet}
        {shop.sheet}
      </Night>
    </>
  );
}

const styles = StyleSheet.create({
  stage: { ...StyleSheet.absoluteFill, backgroundColor: '#000000' },
  shade: {
    ...StyleSheet.absoluteFill,
    experimental_backgroundImage: 'linear-gradient(rgba(0, 0, 0, 0) 74%, rgba(0, 0, 0, 0.6) 92%)',
    transitionProperty: 'opacity',
    transitionDuration: 400,
  },
  mark: { position: 'absolute' },
  number: { position: 'absolute', left: 0, right: 0 },
});
