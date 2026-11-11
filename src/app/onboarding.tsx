import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccentPicker } from '@/components/accent-picker';
import { BrandMark, Dumbbell } from '@/components/brand-mark';
import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { FormGroup } from '@/components/form';
import { GoogleButton } from '@/components/google-button';
import { DailyGoalRows } from '@/components/goal-rows';
import { GrainyGradient } from '@/components/grainy-gradient';
import { Icon, type IconName } from '@/components/icon';
import { LegalNotice } from '@/components/legal';
import { Segmented } from '@/components/segmented';
import { SlideToStart } from '@/components/slide-to-start';
import { startingKg, WeightWheels } from '@/components/weight-log';
import { radius, spacing, useColors } from '@/constants/theme';
import { listBodyWeight, logBodyWeight } from '@/db/body-weight';
import { setUnit, updateSetting } from '@/db/settings';
import { trainingGoals, type Unit } from '@/db/types';
import { getAccount } from '@/db/sync';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import {
  abandonSignIn,
  canSignIn,
  finishSignIn,
  signInError,
  signInWithGoogle,
  type PendingSignIn,
} from '@/lib/account';
import { hasData, type DataSummary } from '@/lib/sync-protocol';
import { trainingGoalLabel } from '@/lib/labels';
import { weeklySets } from '@/lib/recommend';
import { toDisplayWeight } from '@/lib/units';
import { scheduleWaterReminders } from '@/lib/water-reminders';

type Step = 'welcome' | 'back' | 'name' | 'weight' | 'goals' | 'colour';

/** `lower` is the room a step needs below the gradient. */
const steps: { step: Step; title: string; lower: number }[] = [
  { step: 'welcome', title: 'Small goals, every day', lower: 330 },
  { step: 'name', title: 'What should we call you?', lower: 330 },
  { step: 'weight', title: 'What do you weigh?', lower: 470 },
  { step: 'goals', title: 'Your goals', lower: 440 },
  { step: 'colour', title: 'Pick your color', lower: 330 },
];

/** The room Continue with Google and the notice under it add to Welcome. */
const SIGN_IN_LOWER = 100;

/** Shown in place of Welcome to someone whose account already has data, before any of it is touched. */
const welcomeBack = { step: 'back', lower: 400 } as const;

/** What an account holds, as "Workouts" over its count. */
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

/** The room below the gradient while typing: the title, the field and Continue. */
const TYPING_LOWER = 250;
/** What the curved edge rises at its middle, for a circle 1.5 screens wide. */
const ARC = 0.19;
/** The bar holding Back and the step bars. */
const TOP_BAR = 44;
/** How long the ring takes to close for someone coming back. */
const RING_CLOSE = 600;
const glide = { duration: 320, easing: Easing.bezier(0.23, 1, 0.32, 1) };

export default function OnboardingScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  const weights = useQuery(listBodyWeight, []);
  const [index, setIndex] = useState(0);
  const [name, setName] = useState<string>();
  // Set once the wheels move, so an untouched step logs nothing.
  const [kg, setKg] = useState<number | null>(null);
  const slid = useSharedValue(0);
  const keyboard = useKeyboardCover();
  const [signingIn, setSigningIn] = useState(false);
  const [signInFailed, setSignInFailed] = useState<string>();
  // A sign-in the server has accepted for an account with data, until they say what becomes of it.
  const [returning, setReturning] = useState<PendingSignIn>();
  const [confirm, confirmSheet] = useConfirm();
  // Someone back at Welcome from Name, or who left before the last step, may be signed in already.
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  const offersSignIn = canSignIn && (signedIn === false || signingIn);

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

  const page = keyboard.page ?? height;
  const lower = returning ? welcomeBack.lower : steps[index].lower + (index === 0 && offersSignIn ? SIGN_IN_LOWER : 0);
  const hero = page - (keyboard.open ? TYPING_LOWER : lower) - keyboard.cover;
  const heroStyle = useAnimatedStyle(() => ({ height: withTiming(hero, glide) }));
  const arc = width * ARC;
  // One size for every step, so the mark only glides as the gradient grows and shrinks; it shrinks only
  // when the keyboard leaves too little room.
  const shortest = page - Math.max(...steps.map((s) => s.lower)) - insets.top - TOP_BAR - arc;
  const markSize = Math.round(Math.min(width * 0.42, shortest * 0.78));
  const fits = Math.min(1, ((hero - insets.top - TOP_BAR - arc) * 0.85) / markSize);
  const markStyle = useAnimatedStyle(() => ({ transform: [{ scale: withTiming(fits, glide) }] }));

  if (!settings || !weights || signedIn === undefined) return null;

  const given = returning?.profile.given_name;
  const { step, title } = returning
    ? { step: welcomeBack.step, title: given ? `Welcome back, ${given}` : 'Welcome back' }
    : steps[index];
  const last = index === steps.length - 1;
  const typed = (name ?? settings.name).trim();
  const shownKg = kg ?? weights[0]?.kg ?? startingKg;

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
    await save();
    setIndex(index + 1);
  };

  const start = async () => {
    await save();
    await updateSetting(db, 'onboarded', true);
  };

  /** Signs in keeping what `keep` says, and carries on at Name as someone new. */
  const startNew = async (pending: PendingSignIn, keep?: 'phone') => {
    await finishSignIn(db, pending, keep);
    if (!settings.name) setName(pending.profile.given_name);
    setReturning(undefined);
    setIndex(1);
  };

  const continueWithGoogle = async () => {
    setSignInFailed(undefined);
    setSigningIn(true);
    try {
      const pending = await signInWithGoogle(db);
      if (!pending) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      // Coming back: they see what the account holds, and say whether to carry on with it.
      if (hasData(pending.data)) return setReturning(pending);
      await startNew(pending);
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
      // The ring closes, then they're home, where their data comes down around them.
      slid.set(withTiming(1, { duration: RING_CLOSE, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
      await Promise.all([finishSignIn(db, pending), new Promise((done) => setTimeout(done, RING_CLOSE))]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await updateSetting(db, 'onboarded', true);
    });

  const startFresh = async () => {
    if (!(await confirm({ title: 'Delete your account’s data?', action: 'Delete' }))) return;
    await finishReturning((pending) => startNew(pending, 'phone'));
  };

  const changeUnit = async (unit: Unit) => {
    await setUnit(db, unit);
    scheduleWaterReminders(db);
  };

  // What's drawn on the gradient. Its text is sized to the mark, so it doesn't follow the text size.
  const white = c.onAccent;

  /** What the mark holds on each step: you, as you answer. */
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
          <Text allowFontScaling={false} style={[styles.number, { color: white, fontSize: markSize * 0.22 }]}>
            {toDisplayWeight(shownKg, settings.unit).toFixed(1)}
          </Text>
          <Text allowFontScaling={false} style={[styles.unit, { color: white, fontSize: markSize * 0.09 }]}>
            {settings.unit}
          </Text>
        </View>
      );
    }
    if (step === 'goals') {
      return (
        <View style={styles.reading}>
          <Text allowFontScaling={false} style={[styles.number, { color: white, fontSize: markSize * 0.26 }]}>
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
    return <Dumbbell size={markSize} color={white} />;
  };
  const middleKey = {
    welcome: 'mark',
    back: 'mark',
    name: `name:${typed[0]?.toUpperCase() ?? ''}`,
    weight: 'weight',
    goals: `goals:${settings.training_goal}`,
    colour: 'mark',
  }[step];

  return (
    <View onLayout={keyboard.onLayout} style={[styles.page, { backgroundColor: c.background }]}>
      <StatusBar style="light" />
      <Animated.View style={heroStyle}>
        <GrainyGradient pressed={slid} />
        <View style={[styles.topBar, { marginTop: insets.top }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            disabled={!canGoBack}
            hitSlop={12}
            onPress={goBack}
            style={[styles.back, { opacity: index === 0 && !returning ? 0 : 1 }]}>
            <Icon ios="chevron.left" android="arrow_back" color={white} />
          </Pressable>
          <View
            style={styles.bars}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 1, max: steps.length, now: index + 1 }}>
            {steps.map((s, i) => (
              <View
                key={s.step}
                style={[
                  styles.bar,
                  {
                    backgroundColor: white,
                    opacity: i <= index ? 1 : 0.28,
                    transitionProperty: 'opacity',
                    transitionDuration: 250,
                  },
                ]}
              />
            ))}
          </View>
          <View style={styles.back} />
        </View>
        <View style={[styles.stage, { paddingBottom: arc }]}>
          <Animated.View style={markStyle}>
            <BrandMark size={markSize} color={white} close={slid} drawIn>
              <Animated.View
                key={middleKey}
                entering={FadeIn.duration(180)}
                exiting={FadeOut.duration(120)}
                style={styles.middle}>
                {middle()}
              </Animated.View>
            </BrandMark>
          </Animated.View>
        </View>
      </Animated.View>

      <View
        style={[
          styles.lower,
          { backgroundColor: c.background, paddingBottom: keyboard.open ? keyboard.cover + spacing.md : 0 },
        ]}>
        <View
          style={[
            styles.curve,
            {
              top: -arc,
              left: -width * 0.25,
              width: width * 1.5,
              height: width * 1.5,
              borderRadius: width * 0.75,
              backgroundColor: c.background,
            },
          ]}
        />
        {/* Its room is fixed, so at a large text size the step scrolls rather than losing its last control. */}
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.lowerContent,
            { paddingBottom: keyboard.open ? 0 : insets.bottom + spacing.md },
          ]}>
          <Animated.Text
            key={title}
            entering={FadeIn.duration(200)}
            accessibilityRole="header"
            style={[styles.title, { color: c.text }]}>
            {title}
          </Animated.Text>

          <Animated.View key={step} entering={FadeIn.duration(200)} style={styles.form}>
            {step === 'welcome' && (
              <View style={styles.features}>
                {features.map((f) => (
                  <View key={f.title} style={styles.feature}>
                    <View style={[styles.featureIcon, { backgroundColor: c.accentTint }]}>
                      <Icon ios={f.icon.ios} android={f.icon.android} size={22} color={c.accent} />
                    </View>
                    <Text style={[styles.featureTitle, { color: c.textSecondary }]}>{f.title}</Text>
                  </View>
                ))}
              </View>
            )}
            {step === 'back' && (
              <View style={styles.features}>
                {held
                  .filter(({ kind }) => returning!.data[kind] > 0)
                  .map(({ kind, one, many }) => (
                    <View key={kind} style={styles.feature}>
                      <Text style={[styles.heldCount, { color: c.text }]}>
                        {returning!.data[kind].toLocaleString()}
                      </Text>
                      <Text style={[styles.featureTitle, { color: c.textSecondary }]}>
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
                placeholderTextColor={c.textSecondary}
                autoCapitalize="words"
                autoCorrect={false}
                autoComplete="name-given"
                textContentType="givenName"
                maxLength={40}
                returnKeyType="next"
                selectionColor={c.accent}
                style={[styles.input, { color: c.text, borderBottomColor: c.separator }]}
              />
            )}
            {step === 'weight' && (
              <>
                <Segmented
                  options={[
                    { value: 'kg', title: 'kg' },
                    { value: 'lb', title: 'lb' },
                  ]}
                  value={settings.unit}
                  onChange={changeUnit}
                />
                <WeightWheels
                  key={settings.unit}
                  unit={settings.unit}
                  startKg={shownKg}
                  band={c.surface}
                  onChange={setKg}
                />
              </>
            )}
            {step === 'goals' && (
              <>
                <Segmented
                  options={trainingGoals.map((goal) => ({ value: goal, title: trainingGoalLabel[goal] }))}
                  value={settings.training_goal}
                  onChange={(goal) => updateSetting(db, 'training_goal', goal)}
                />
                <FormGroup>
                  <DailyGoalRows settings={settings} />
                </FormGroup>
              </>
            )}
            {step === 'colour' && (
              <FormGroup>
                <AccentPicker value={settings.accent} onChange={(accent) => updateSetting(db, 'accent', accent)} />
              </FormGroup>
            )}
          </Animated.View>

          {step === 'back' ? (
            <Button title="Restore" onPress={restore} disabled={signingIn} style={styles.continue} />
          ) : last ? (
            <Animated.View key="slide" entering={FadeIn.duration(200)}>
              <SlideToStart width={width - spacing.lg * 2} onStart={start} progress={slid} />
            </Animated.View>
          ) : (
            <Button title="Continue" onPress={next} disabled={signingIn} style={styles.continue} />
          )}
          {(step === 'back' || (step === 'welcome' && offersSignIn)) && (
            <View>
              {step === 'back' ? (
                <Button
                  title="Start Fresh"
                  variant="plain"
                  onPress={startFresh}
                  disabled={signingIn}
                  style={styles.continue}
                />
              ) : (
                <>
                  <GoogleButton onPress={continueWithGoogle} busy={signingIn} style={styles.continue} />
                  <LegalNotice style={styles.legal} />
                </>
              )}
              {signInFailed && (
                <Animated.Text
                  entering={FadeIn.duration(150)}
                  accessibilityLiveRegion="polite"
                  style={[styles.failed, { color: c.destructive }]}>
                  {signInFailed}
                </Animated.Text>
              )}
            </View>
          )}
        </ScrollView>
      </View>
      {confirmSheet}
    </View>
  );
}

/**
 * How much of the page the keyboard covers while it's up, from its top edge: nothing where the
 * window already shrinks for it, and the navigation bar under it where it doesn't.
 */
function useKeyboardCover() {
  const [top, setTop] = useState<number | null>(null);
  const [page, setPage] = useState<number>();

  useEffect(() => {
    const ios = process.env.EXPO_OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) =>
      setTop(e.endCoordinates.screenY),
    );
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setTop(null));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return {
    open: top !== null,
    cover: top !== null && page ? Math.max(0, page - top) : 0,
    page,
    onLayout: (e: LayoutChangeEvent) => setPage(e.nativeEvent.layout.height),
  };
}

const styles = StyleSheet.create({
  page: { flex: 1, overflow: 'hidden' },
  topBar: { height: TOP_BAR, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  bars: { flex: 1, flexDirection: 'row', gap: 6, paddingHorizontal: spacing.sm },
  bar: { flex: 1, height: 3, borderRadius: radius.pill },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  middle: { alignItems: 'center', justifyContent: 'center' },
  initial: { fontWeight: '700' },
  reading: { alignItems: 'center' },
  centred: { textAlign: 'center' },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  unit: { fontWeight: '600', opacity: 0.7, marginTop: -2 },
  lower: { flex: 1 },
  // As tall as its room at least, so a step that fits is laid out as if nothing scrolled.
  lowerContent: { flexGrow: 1, paddingHorizontal: spacing.lg, alignItems: 'stretch', gap: spacing.md },
  curve: { position: 'absolute' },
  title: {
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.4,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  form: { flexGrow: 1, justifyContent: 'center', gap: spacing.md },
  features: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xl },
  feature: { alignItems: 'center', gap: spacing.sm },
  featureIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: { fontSize: 13, fontWeight: '600' },
  heldCount: { fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  input: {
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
    fontSize: 26,
    fontWeight: '600',
    textAlign: 'center',
  },
  continue: { minHeight: 56 },
  legal: { marginTop: spacing.sm + spacing.xs },
  // Red on the page colour: large enough, and heavy enough, to read.
  failed: {
    position: 'absolute',
    top: '100%',
    marginTop: spacing.xs,
    alignSelf: 'center',
    fontSize: 15,
    fontWeight: '600',
  },
});
