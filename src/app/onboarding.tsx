import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  LayoutAnimationConfig,
  LinearTransition,
  ReduceMotion,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppleButton } from '@/components/apple-button';
import { BrandMark } from '@/components/brand-mark';
import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { stepGoals } from '@/components/goal-rows';
import { GoogleButton } from '@/components/google-button';
import { GrainyGradient } from '@/components/grainy-gradient';
import { Icon, type IconName } from '@/components/icon';
import { LegalNotice } from '@/components/legal';
import { LiveText } from '@/components/live-text';
import { Choice, GoalTile, onGradient, StepBars, Swatches } from '@/components/onboarding-controls';
import { Ruler } from '@/components/ruler';
import { SlideToStart } from '@/components/slide-to-start';
import { startingKg, weightRange } from '@/components/weight-log';
import { accents } from '@/constants/accents';
import { spacing, useColors } from '@/constants/theme';
import { listBodyWeight, logBodyWeight } from '@/db/body-weight';
import { setUnit, updateSetting } from '@/db/settings';
import { addStarter } from '@/db/starter';
import { trainingGoals, type Unit } from '@/db/types';
import { getAccount } from '@/db/sync';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import {
  abandonSignIn,
  canSignIn,
  finishSignIn,
  signIn,
  signInError,
  signInProviders,
  type PendingSignIn,
} from '@/lib/account';
import { startOfDay } from '@/lib/days';
import { liftSplash, splash, splashUp } from '@/lib/splash';
import { hasData, type DataSummary, type Provider } from '@/lib/sync-protocol';
import { trainingGoalLabel } from '@/lib/labels';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';
import { weeklySets } from '@/lib/recommend';
import {
  fromDisplayWater,
  fromDisplayWeight,
  toDisplayWater,
  toDisplayWeight,
  waterGoals,
  waterUnit,
} from '@/lib/units';
import { scheduleWaterReminders } from '@/lib/water-reminders';

type Step = 'welcome' | 'back' | 'name' | 'weight' | 'goals' | 'colour';

const steps: { step: Step; title: string }[] = [
  { step: 'welcome', title: 'Small goals,\nevery day' },
  { step: 'name', title: 'What should we\ncall you?' },
  { step: 'weight', title: 'What do you weigh?' },
  { step: 'goals', title: 'Your goals' },
  { step: 'colour', title: 'Pick your color' },
];

/** What an account holds, as its count over "Workouts". */
const held: { kind: keyof DataSummary; one: string; many: string }[] = [
  { kind: 'workouts', one: 'Workout', many: 'Workouts' },
  { kind: 'templates', one: 'Template', many: 'Templates' },
  { kind: 'weigh_ins', one: 'Weigh-In', many: 'Weigh-Ins' },
  { kind: 'drinks', one: 'Drink', many: 'Drinks' },
];

const features: { title: string; icon: IconName }[] = [
  { title: 'Workouts', icon: { ios: 'dumbbell.fill', android: 'fitness_center' } },
  { title: 'Water', icon: { ios: 'drop.fill', android: 'water_drop' } },
  { title: 'Steps', icon: { ios: 'figure.walk', android: 'directions_walk' } },
];

/** The bar holding Back and the step bars. */
const TOP_BAR = 44;
/** How wide the mark's room is, as large as the page allows, up to this. */
const MARK = 208;
/** What the mark's room leaves of the space for it above and below. */
const MARK_FILLS = 0.8;
/** How much of its room's width the W takes. */
const W_WIDTH = 0.8;
/** How tall what the room holds is, against its width: the W is 0.48 of it, a reading up to about 0.52. */
const MARK_TALL = 0.55;
/** How long the lights take to press down for someone coming back. */
const PRESS = 600;
/** How long the lights take to come up round the splash screen's mark, and when the mark starts to grow: once the splash screen's own has faded. */
const LIGHTS_UP = 500;
const OPENS = 450;
/** How long the page takes to gather back into the mark alone, on the way out. */
const LEAVES = 400;
const ease = Easing.bezier(0.23, 1, 0.32, 1);
const glide = { duration: 360, easing: ease };

/**
 * How far the foot's buttons and Terms line follow the text size. Unbounded, at the largest sizes they'd
 * take the middle of the screen, where the splash screen's W hands over to the page.
 */
const FOOT_GROWS = 1.3;

/** How far words and controls come up as they arrive. */
const RISE = 14;

/** A step's words and controls come up into place, the controls a moment after the words. */
const rise = (still: boolean, delay = 0) => riseIn(RISE, still).delay(delay).duration(420).easing(ease);

const tenths = (kg: number, unit: Unit) => Math.round(toDisplayWeight(kg, unit) * 10);

export default function OnboardingScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  // What glides to a new place is there at once with Reduce Motion.
  const glides = still ? undefined : LinearTransition.duration(glide.duration).easing(ease);
  const settings = useSettings();
  const weights = useQuery(listBodyWeight, []);
  const [index, setIndex] = useState(0);
  const [name, setName] = useState<string>();
  // Set once the ruler moves, so an untouched step logs nothing.
  const [kg, setKg] = useState<number | null>(null);
  const slid = useSharedValue(0);
  const breath = useSharedValue(0);
  // Launched into, the page opens out of the splash screen, and it closes back into the same on the
  // way home. It starts as the splash screen over again, so that going is never seen: its colour,
  // which clears to show the lights, and its mark alone, which is `opened` at 0. At 1 it's the page.
  const [fromSplash] = useState(splashUp);
  const lit = useSharedValue(fromSplash ? 0 : 1);
  const opened = useSharedValue(fromSplash ? 0 : 1);
  const opening = useRef(false);
  const pageHeight = useSharedValue(0);
  /** How far down the page the middle of the mark is. */
  const markAt = useSharedValue(0);
  const [signingIn, setSigningIn] = useState(false);
  // Which sign-in button was pressed last: it shows the wait, and the account it made is that one's.
  const [via, setVia] = useState<Provider>();
  // Google's button grows with the text size, and Apple's beside it keeps to its height.
  const [googleHeight, setGoogleHeight] = useState(0);
  const [signInFailed, setSignInFailed] = useState<string>();
  // A sign-in the server has accepted for an account with data, until they say what becomes of it.
  const [returning, setReturning] = useState<PendingSignIn>();
  const [confirm, confirmSheet] = useConfirm();
  // Someone back at Welcome from Name, or who left before the last step, may be signed in already.
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  const offersSignIn = canSignIn && (signedIn === false || signingIn);
  const offersApple = offersSignIn && signInProviders.includes('apple');

  const goBack = () => {
    if (!returning) return setIndex(index - 1);
    // Backing out of the choice is backing out of the sign-in: nothing was touched.
    abandonSignIn(returning);
    setReturning(undefined);
    setSignInFailed(undefined);
  };
  const canGoBack = (index > 0 || returning !== undefined) && !signingIn;

  useEffect(() => {
    if (index === 0 && !returning) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack) goBack();
      return true;
    });
    return () => back.remove();
  });

  // What stands at the foot of the page rides up on the keyboard, frame for frame with it.
  const keyboard = useAnimatedKeyboard();
  const lift = useDerivedValue(() => Math.max(0, keyboard.height.get() - insets.bottom));
  const liftStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.get() }] }));

  // The mark takes the room the step leaves it: it glides to its new size as the step changes,
  // and gives way to the keyboard as that comes up, going altogether where there's no room left.
  const markSize = Math.round(Math.min(width * 0.5, MARK));
  const room = useSharedValue(markSize / MARK_FILLS);
  const fit = (height: number) => {
    'worklet';
    return Math.min(1, Math.max(0, height * MARK_FILLS) / (markSize * MARK_TALL));
  };
  const fitsStep = useDerivedValue(() => withTiming(fit(room.get()), glide));
  // Where the stage is on screen moves with the page's scroll, as at a large text size.
  const scrolled = useSharedValue(0);
  const markStyle = useAnimatedStyle(() => {
    const fits = (fitsStep.get() * fit(room.get() - lift.get())) / fit(room.get());
    // With Reduce Motion the W never travels to or from the splash screen's: it stays in its room, and
    // the splash screen and the way home dissolve over it.
    const closed = still ? 0 : 1 - opened.get();
    return {
      opacity: interpolate(fits, [0.3, 0.45], [0, 1], 'clamp'),
      transform: [
        { translateY: (pageHeight.get() / 2 - (markAt.get() - scrolled.get())) * closed - lift.get() / 2 },
        // Closed, the W is the splash screen's, which is `splash.mark` wide.
        { scale: fits + (splash.mark / (markSize * W_WIDTH) - fits) * closed },
      ],
    };
  });
  // On a small screen at a large text size the keyboard takes more than the mark's room.
  const headerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.min(0, room.get() - lift.get()) }],
  }));
  // The rest of the page comes in round the mark as it opens, the words rising and the buttons last.
  const unlitStyle = useAnimatedStyle(() => ({ opacity: 1 - lit.get() }));
  const openStyle = useAnimatedStyle(() => ({ opacity: opened.get() }));
  const risenStyle = useAnimatedStyle(() => ({
    opacity: opened.get(),
    // With Reduce Motion it only fades.
    transform: [{ translateY: still ? 0 : (1 - opened.get()) * RISE }],
  }));
  const lastStyle = useAnimatedStyle(() => ({ opacity: interpolate(opened.get(), [0.6, 1], [0, 1], 'clamp') }));

  const unit = settings?.unit ?? 'kg';
  const shownKg = kg ?? weights?.[0]?.kg ?? startingKg;
  // The weight under the ruler's needle, in tenths, as it moves: the mark's reading follows it.
  const reading = useSharedValue(tenths(shownKg, unit));
  const readingText = useDerivedValue(() => (reading.get() / 10).toFixed(1));
  // Its unit goes with it, so the two change in one frame: never a weight in pounds marked kg.
  const readingUnit = useSharedValue<string>(unit);
  useLayoutEffect(() => {
    reading.set(tenths(shownKg, unit));
    readingUnit.set(unit);
    // Only a change of unit moves the reading from here: the ruler moves it otherwise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit]);

  if (!settings || !weights || signedIn === undefined) return null;

  const given = returning?.profile.given_name;
  const { step, title } = returning
    ? { step: 'back' as const, title: given ? `Welcome back,\n${given}` : 'Welcome back' }
    : steps[index];
  const last = index === steps.length - 1;
  const typed = (name ?? settings.name).trim();
  const atSignIn = step === 'welcome' && offersSignIn;

  const save = async () => {
    if (name !== undefined) await updateSetting(db, 'name', name.trim());
    if (kg !== null) {
      await logBodyWeight(db, kg);
      setKg(null);
    }
  };

  const next = async () => {
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // The lights swell a little and settle as the step turns.
    breath.set(withSequence(withTiming(0.4, { duration: 200 }), withTiming(0, { duration: 700 })));
    await save();
    setIndex(index + 1);
  };

  /** Lifts the splash screen and opens the page: called once the page knows where its mark is. */
  const open = () => {
    if (opening.current || !fromSplash) return;
    opening.current = true;
    liftSplash();
    // The splash screen goes once the page has drawn, which on a first launch takes a while: the
    // second frame from here comes after that, however long it takes.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        // Fades, with Reduce Motion too: only the W's travel is left out then.
        lit.set(withTiming(1, { duration: LIGHTS_UP, reduceMotion: ReduceMotion.Never }));
        opened.set(
          withDelay(
            OPENS,
            withTiming(1, { duration: 600, easing: ease, reduceMotion: ReduceMotion.Never }),
            ReduceMotion.Never,
          ),
        );
      }),
    );
  };

  /** Everything but the mark goes, and the mark gathers to where the way home picks it up. */
  const leave = () => {
    opened.set(
      withTiming(0, { duration: LEAVES, easing: Easing.inOut(Easing.cubic), reduceMotion: ReduceMotion.Never }),
    );
    return new Promise((done) => setTimeout(done, LEAVES));
  };

  const start = async () => {
    await Promise.all([save(), leave()]);
    // Someone new arrives at a workout planned for today, not an empty one.
    await addStarter(db, startOfDay(Date.now()));
    await updateSetting(db, 'onboarded', true);
  };

  /**
   * Signs in keeping what `keep` says, and carries on at Name as someone new. A name Apple gave is
   * taken as it is, and Name passed over: Apple asked for it already.
   */
  const startNew = async (pending: PendingSignIn, provider: Provider | undefined, keep?: 'phone') => {
    await finishSignIn(db, pending, keep);
    setReturning(undefined);
    const given = pending.profile.given_name;
    if (provider === 'apple' && given && !settings.name) {
      await updateSetting(db, 'name', given);
      return setIndex(2);
    }
    if (!settings.name) setName(given);
    setIndex(1);
  };

  const continueWith = async (provider: Provider) => {
    if (signingIn) return;
    setSignInFailed(undefined);
    setVia(provider);
    setSigningIn(true);
    try {
      const pending = await signIn(db, provider);
      if (!pending) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      // Coming back: they see what the account holds, and say whether to carry on with it.
      if (hasData(pending.data)) return setReturning(pending);
      await startNew(pending, provider);
    } catch (error) {
      setSignInFailed(signInError(error));
    } finally {
      setSigningIn(false);
    }
  };

  const finishReturning = async (task: (pending: PendingSignIn) => Promise<void>) => {
    setSignInFailed(undefined);
    setSigningIn(true);
    try {
      await task(returning!);
    } catch (error) {
      slid.set(withTiming(0, glide));
      setSignInFailed(signInError(error));
    } finally {
      setSigningIn(false);
    }
  };

  const restore = () =>
    finishReturning(async (pending) => {
      // The lights press down, then they're home, where their data comes down around them.
      slid.set(withTiming(1, { duration: PRESS, easing: ease }));
      await Promise.all([finishSignIn(db, pending), new Promise((done) => setTimeout(done, PRESS))]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await leave();
      await updateSetting(db, 'onboarded', true);
    });

  const startFresh = async () => {
    if (!(await confirm({ title: 'Delete your account’s data?', action: 'Delete' }))) return;
    await finishReturning((pending) => startNew(pending, via, 'phone'));
  };

  const changeUnit = async (unit: Unit) => {
    await setUnit(db, unit);
    scheduleWaterReminders(db);
  };

  const range = weightRange[settings.unit];
  const water = waterUnit(settings.unit);
  const waterNow = toDisplayWater(settings.water_goal_ml, settings.unit);
  const waterAt = nearest(waterGoals[water], waterNow);
  const stepsAt = nearest(stepGoals, settings.step_goal);
  const setWater = (at: number) => async () => {
    await updateSetting(db, 'water_goal_ml', fromDisplayWater(waterGoals[water][at], settings.unit));
    scheduleWaterReminders(db);
  };
  const setSteps = (at: number) => () => updateSetting(db, 'step_goal', stepGoals[at]);

  // Its text is sized to the mark, so it doesn't follow the text size.
  const white = onGradient.text;

  /** What the stage holds on each step: the W, or you, as you answer. */
  const middle = () => {
    if (step === 'name' && typed) {
      return (
        <Text allowFontScaling={false} style={[styles.initial, { color: white, fontSize: markSize * 0.4 }]}>
          {typed[0].toUpperCase()}
        </Text>
      );
    }
    if (step === 'name') return <Icon ios="person.fill" android="person" size={markSize * 0.34} color={white} />;
    if (step === 'weight') {
      return (
        <View style={styles.reading}>
          <LiveText
            text={readingText}
            initial={(tenths(shownKg, settings.unit) / 10).toFixed(1)}
            style={[styles.number, { color: white, fontSize: markSize * 0.25, width: markSize * 0.72 }]}
          />
          <LiveText
            text={readingUnit}
            initial={settings.unit}
            style={[styles.unit, { color: white, fontSize: markSize * 0.09, width: markSize * 0.4 }]}
          />
        </View>
      );
    }
    if (step === 'goals') {
      return (
        <View style={styles.reading}>
          <Text allowFontScaling={false} style={[styles.number, { color: white, fontSize: markSize * 0.28 }]}>
            {weeklySets[settings.training_goal]}
          </Text>
          <Text
            allowFontScaling={false}
            style={[styles.unit, styles.centred, { color: white, fontSize: markSize * 0.07 }]}>
            {'sets per muscle\nevery week'}
          </Text>
        </View>
      );
    }
    return <BrandMark size={markSize * W_WIDTH} color={white} />;
  };
  const middleKey = {
    welcome: 'mark',
    back: 'mark',
    name: `name:${typed[0]?.toUpperCase() ?? ''}`,
    weight: 'weight',
    goals: `goals:${settings.training_goal}`,
    colour: 'mark',
  }[step];
  // What the stage shows: the W on the steps that have it, and each other step's own.
  const stageKey = middleKey === 'mark' ? 'mark' : step;

  return (
    <View
      onLayout={(e) => pageHeight.set(e.nativeEvent.layout.height)}
      style={[styles.page, { backgroundColor: c.gradient.base }]}>
      <StatusBar style="light" />
      <GrainyGradient deep pressed={last || returning ? slid : breath} />
      {fromSplash && (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: splash.color }, unlitStyle]}
        />
      )}

      <Animated.View style={[styles.topBar, { marginTop: insets.top }, openStyle]}>
        {step === 'welcome' ? (
          <Animated.Text key="brand" entering={fadeIn(400)} style={[styles.brand, { color: onGradient.secondary }]}>
            WELLSTEAD
          </Animated.Text>
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              disabled={!canGoBack}
              hitSlop={12}
              onPress={goBack}
              style={styles.back}>
              <Icon ios="chevron.left" android="arrow_back" color={white} />
            </Pressable>
            {!returning && (
              <Animated.View entering={fadeIn(300)} style={styles.progress}>
                <StepBars count={steps.length - 1} at={index - 1} />
              </Animated.View>
            )}
          </>
        )}
      </Animated.View>

      {/* At a large text size the step scrolls rather than losing its last control. */}
      <Animated.ScrollView
        scrollViewOffset={scrolled}
        bounces={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}>
        <Animated.View style={[headerStyle, risenStyle]}>
          <Animated.View key={title} entering={rise(still)} style={styles.header}>
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={1.4}
              style={[styles.title, step === 'welcome' && styles.cover, { color: white }]}>
              {title}
            </Text>
            {step === 'welcome' && (
              <View style={styles.features}>
                {features.map((f) => (
                  <View key={f.title} style={styles.feature}>
                    <Icon ios={f.icon.ios} android={f.icon.android} size={18} color={onGradient.secondary} />
                    <Text style={[styles.featureTitle, { color: white }]}>{f.title}</Text>
                  </View>
                ))}
              </View>
            )}
          </Animated.View>
        </Animated.View>

        <View
          onLayout={({ nativeEvent: { layout } }) => {
            room.set(layout.height);
            markAt.set(insets.top + TOP_BAR + layout.y + layout.height / 2);
            open();
          }}
          style={[styles.stage, { minHeight: markSize * 0.6 }]}>
          <Animated.View layout={glides}>
            {/* What's there first is the splash screen's W, already in place: it doesn't fade in. */}
            <LayoutAnimationConfig skipEntering>
              {/* Only as tall as what it holds, so a short screen's step isn't pushed past its foot. */}
              <Animated.View style={[markStyle, { width: markSize, height: markSize * MARK_TALL }]}>
                {/* Steps crossfade. Within one, a change (a letter typed, a goal picked) only fades in: an exit
                    there could start from a half-faded view, and Reanimated starts every fade-out from whole. */}
                <Animated.View
                  key={stageKey}
                  entering={fadeIn(200)}
                  exiting={fadeOut(150)}
                  style={[StyleSheet.absoluteFill, styles.middle]}>
                  <LayoutAnimationConfig skipEntering>
                    <Animated.View key={middleKey} entering={fadeIn(200)} style={styles.middle}>
                      {middle()}
                    </Animated.View>
                  </LayoutAnimationConfig>
                </Animated.View>
              </Animated.View>
            </LayoutAnimationConfig>
          </Animated.View>
        </View>

        <Animated.View style={[liftStyle, openStyle]}>
          <Animated.View key={step} entering={rise(still, 70)} style={styles.controls}>
            {step === 'back' && (
              <View style={styles.held}>
                {held
                  .filter(({ kind }) => returning!.data[kind] > 0)
                  .map(({ kind, one, many }) => (
                    <View key={kind}>
                      <Text style={[styles.heldCount, { color: white }]}>{returning!.data[kind].toLocaleString()}</Text>
                      <Text style={[styles.heldLabel, { color: onGradient.secondary }]}>
                        {returning!.data[kind] === 1 ? one : many}
                      </Text>
                    </View>
                  ))}
              </View>
            )}
            {step === 'name' && (
              <TextInput
                accessibilityLabel="Name"
                autoFocus
                defaultValue={name ?? settings.name}
                onChangeText={setName}
                onSubmitEditing={next}
                placeholder="Name"
                placeholderTextColor={onGradient.faint}
                autoCapitalize="words"
                autoCorrect={false}
                autoComplete="name-given"
                textContentType="givenName"
                maxLength={40}
                returnKeyType="next"
                selectionColor={white}
                cursorColor={white}
                style={[styles.input, { color: white, borderBottomColor: onGradient.line }]}
              />
            )}
            {step === 'weight' && (
              <>
                <View style={styles.units}>
                  <Choice
                    options={[
                      { value: 'kg', title: 'kg' },
                      { value: 'lb', title: 'lb' },
                    ]}
                    value={settings.unit}
                    onChange={changeUnit}
                  />
                </View>
                <Animated.View key={settings.unit} entering={fadeIn(200)} style={styles.bleed}>
                  <Ruler
                    width={width}
                    label="Weight"
                    value={`${(tenths(shownKg, settings.unit) / 10).toFixed(1)} ${settings.unit}`}
                    from={range.from}
                    to={range.to}
                    start={tenths(shownKg, settings.unit) - range.from * 10}
                    live={reading}
                    onChange={(tick) => setKg(fromDisplayWeight(range.from + tick / 10, settings.unit))}
                    color={white}
                  />
                </Animated.View>
              </>
            )}
            {step === 'goals' && (
              <>
                <Choice
                  options={trainingGoals.map((goal) => ({ value: goal, title: trainingGoalLabel[goal] }))}
                  value={settings.training_goal}
                  onChange={(goal) => updateSetting(db, 'training_goal', goal)}
                />
                <View style={styles.tiles}>
                  <GoalTile
                    label="Water"
                    icon={features[1].icon}
                    value={`${waterGoals[water][waterAt].toLocaleString()} ${water}`}
                    onLess={waterAt > 0 ? setWater(waterAt - 1) : undefined}
                    onMore={waterAt < waterGoals[water].length - 1 ? setWater(waterAt + 1) : undefined}
                  />
                  <GoalTile
                    label="Steps"
                    icon={features[2].icon}
                    value={stepGoals[stepsAt].toLocaleString()}
                    onLess={stepsAt > 0 ? setSteps(stepsAt - 1) : undefined}
                    onMore={stepsAt < stepGoals.length - 1 ? setSteps(stepsAt + 1) : undefined}
                  />
                </View>
              </>
            )}
            {step === 'colour' && (
              <>
                <Animated.Text
                  key={settings.accent}
                  entering={fadeIn(200)}
                  style={[styles.accentName, { color: white }]}>
                  {accents[settings.accent].name}
                </Animated.Text>
                <Swatches value={settings.accent} onChange={(accent) => updateSetting(db, 'accent', accent)} />
              </>
            )}
          </Animated.View>
        </Animated.View>
      </Animated.ScrollView>

      <Animated.View style={[liftStyle, lastStyle]}>
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          {signInFailed && (
            <Animated.View entering={fadeIn(150)} accessibilityLiveRegion="polite" style={styles.failed}>
              <Icon ios="exclamationmark.circle.fill" android="error" size={18} color={white} />
              <Text style={[styles.failedText, { color: white }]}>{signInFailed}</Text>
            </Animated.View>
          )}
          {step === 'back' ? (
            <>
              <Button title="Restore" variant="white" onPress={restore} disabled={signingIn} style={styles.action} />
              <Button
                title="Start Fresh"
                variant="ghost"
                onPress={startFresh}
                disabled={signingIn}
                style={styles.action}
              />
            </>
          ) : last ? (
            <Animated.View key="slide" entering={fadeIn(240)}>
              <SlideToStart width={width - spacing.lg * 2} onStart={start} progress={slid} />
            </Animated.View>
          ) : (
            <>
              {atSignIn && (
                <Animated.View entering={fadeIn(200)} style={styles.signIn}>
                  {offersApple && (
                    <AppleButton
                      dark
                      height={Math.max(styles.action.minHeight, googleHeight)}
                      onPress={() => continueWith('apple')}
                      busy={signingIn && via === 'apple'}
                    />
                  )}
                  {signInProviders.includes('google') && (
                    <GoogleButton
                      dark
                      onPress={() => continueWith('google')}
                      onLayout={(event) => setGoogleHeight(event.nativeEvent.layout.height)}
                      maxFontSizeMultiplier={FOOT_GROWS}
                      busy={signingIn && via === 'google'}
                      style={styles.action}
                    />
                  )}
                  <LegalNotice
                    colors={{ text: onGradient.secondary, link: white }}
                    maxFontSizeMultiplier={FOOT_GROWS}
                  />
                </Animated.View>
              )}
              {/* Not Now goes on without an account; from Name it's Continue, in the same place. */}
              <Animated.View key={atSignIn ? 'not-now' : 'continue'} entering={fadeIn(200)}>
                <Button
                  title={atSignIn ? 'Not Now' : 'Continue'}
                  maxFontSizeMultiplier={FOOT_GROWS}
                  variant={atSignIn ? 'ghost' : 'white'}
                  onPress={next}
                  disabled={signingIn}
                  style={styles.action}
                />
              </Animated.View>
            </>
          )}
        </View>
      </Animated.View>
      {confirmSheet}
    </View>
  );
}

/** Where in `options`, which rise, the one nearest `value` is. */
function nearest(options: number[], value: number): number {
  return options.reduce(
    (best, option, at) => (Math.abs(option - value) < Math.abs(options[best] - value) ? at : best),
    0,
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  topBar: { height: TOP_BAR, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  // As tall as its room at least, so a step that fits is laid out as if nothing scrolled.
  content: { flexGrow: 1, paddingHorizontal: spacing.lg },
  header: { paddingTop: spacing.md, gap: spacing.sm },
  progress: { flex: 1, height: TOP_BAR, justifyContent: 'center' },
  brand: { fontSize: 13, fontWeight: '700', letterSpacing: 2.4, marginLeft: spacing.md },
  title: { fontSize: 36, lineHeight: 42, fontWeight: '700', letterSpacing: -0.6 },
  // Welcome is the cover: its words are larger than a step's question.
  cover: { fontSize: 46, lineHeight: 50, letterSpacing: -1.2 },
  features: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.md + spacing.xs,
    rowGap: spacing.sm,
    marginTop: spacing.xs,
  },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  featureTitle: { fontSize: 16, fontWeight: '600' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  middle: { alignItems: 'center', justifyContent: 'center' },
  initial: { fontWeight: '700' },
  reading: { alignItems: 'center' },
  centred: { textAlign: 'center' },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  unit: { fontWeight: '600', opacity: 0.7, marginTop: -2 },
  controls: { gap: spacing.md, paddingBottom: spacing.lg },
  held: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xl, rowGap: spacing.md },
  heldCount: { fontSize: 30, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  heldLabel: { fontSize: 15, fontWeight: '600' },
  input: {
    minHeight: 60,
    borderBottomWidth: 1.5,
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  units: { width: 148, alignSelf: 'center' },
  // The ruler runs off both edges of the screen.
  bleed: { marginHorizontal: -spacing.lg },
  tiles: { flexDirection: 'row', gap: spacing.sm + spacing.xs },
  accentName: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  footer: { paddingHorizontal: spacing.lg, gap: spacing.sm + spacing.xs },
  action: { minHeight: 56 },
  signIn: { gap: spacing.sm + spacing.xs },
  failed: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  failedText: { fontSize: 15, fontWeight: '600' },
});
