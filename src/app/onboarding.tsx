import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccentPicker } from '@/components/accent-picker';
import { Chip } from '@/components/chip';
import { FormGroup } from '@/components/form';
import { GoalRows } from '@/components/goal-rows';
import { GrainyGradient } from '@/components/grainy-gradient';
import { Icon } from '@/components/icon';
import { artFor, OnboardingArt, type ArtScene } from '@/components/onboarding-art';
import { SlideToStart } from '@/components/slide-to-start';
import { startingKg, WeightWheels } from '@/components/weight-log';
import { radius, spacing, useColors } from '@/constants/theme';
import { listBodyWeight, logBodyWeight } from '@/db/body-weight';
import { getSettings, updateSetting } from '@/db/settings';
import type { Unit } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { scheduleWaterReminders } from '@/lib/water-reminders';

/** `lower` is the room a step needs below the art; the art takes the rest. */
const steps: { scene: ArtScene; title: string; lower: number }[] = [
  { scene: 'welcome', title: 'Small goals, every day', lower: 330 },
  { scene: 'name', title: 'What should we call you?', lower: 400 },
  { scene: 'weight', title: 'What do you weigh?', lower: 540 },
  { scene: 'goals', title: 'Your daily goals', lower: 440 },
  { scene: 'colour', title: 'Pick your color', lower: 380 },
];

/** What the curved edge rises at its middle, for a circle 1.5 screens wide. */
const ARC = 0.19;
const BADGE = 76;
const SMALLEST_PANEL = 190;
/** How far tucked art runs behind the curve's top. */
const TUCK = 14;

export default function OnboardingScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const settings = useQuery(getSettings, []);
  const weights = useQuery(listBodyWeight, []);
  const [step, setStep] = useState(0);
  const [name, setName] = useState<string>();
  // Set once the wheels move, so an untouched step logs nothing.
  const [kg, setKg] = useState<number | null>(null);

  useEffect(() => {
    if (step === 0) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep(step - 1);
      return true;
    });
    return () => back.remove();
  }, [step]);

  const panel = Math.max(SMALLEST_PANEL, height - steps[step].lower);
  const panelStyle = useAnimatedStyle(() => ({
    height: withTiming(panel, { duration: 280, easing: Easing.bezier(0.23, 1, 0.32, 1) }),
  }));

  if (!settings || !weights) return null;

  const { scene, title } = steps[step];
  const last = step === steps.length - 1;
  const arc = width * ARC;
  const { tucked, ratio } = artFor(scene);
  const below = tucked ? arc - TUCK : arc + BADGE / 2;
  const artRoom = panel - insets.top - below - spacing.lg;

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
    setStep(step + 1);
  };

  const start = async () => {
    await save();
    await updateSetting(db, 'onboarded', true);
  };

  const setUnit = async (unit: Unit) => {
    await updateSetting(db, 'unit', unit);
    scheduleWaterReminders(db);
  };

  return (
    <KeyboardAvoidingView
      behavior="position"
      style={[styles.page, { backgroundColor: c.background }]}
      contentContainerStyle={styles.page}>
      <StatusBar style="light" />
      <Animated.View style={[panelStyle, { paddingTop: insets.top + spacing.sm, paddingBottom: below }]}>
        <GrainyGradient />
        <Animated.View
          key={scene}
          entering={FadeIn.duration(260)}
          style={[styles.art, tucked && styles.artTucked]}>
          <OnboardingArt scene={scene} width={Math.min(width, artRoom * ratio)} />
        </Animated.View>
        {step > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={12}
            onPress={() => setStep(step - 1)}
            style={[styles.back, { top: insets.top + spacing.sm }]}>
            <Icon ios="chevron.left" android="arrow_back" color="#FFFFFF" />
          </Pressable>
        )}
      </Animated.View>

      <View
        style={[styles.lower, { backgroundColor: c.background, paddingBottom: insets.bottom + spacing.md }]}>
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
        <View style={[styles.badge, { marginTop: -arc - BADGE / 2, backgroundColor: c.gradient.base }]}>
          <Image source={require('../../assets/images/splash-icon.png')} style={styles.mark} />
        </View>
        <View style={[styles.pill, { backgroundColor: c.accentTint }]}>
          <Text style={[styles.pillText, { color: c.accent }]}>Step {step + 1}</Text>
        </View>
        <Animated.Text
          key={title}
          entering={FadeIn.duration(200)}
          style={[styles.title, { color: c.text }]}
          numberOfLines={2}>
          {title}
        </Animated.Text>

        <Animated.View key={`form${step}`} entering={FadeIn.duration(200)} style={styles.form}>
          {step === 1 && (
            <TextInput
              accessibilityLabel="Name"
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
              style={[styles.input, { backgroundColor: c.surface, color: c.text }]}
            />
          )}
          {step === 2 && (
            <>
              <View style={styles.units}>
                {(['kg', 'lb'] as Unit[]).map((unit) => (
                  <Chip key={unit} title={unit} selected={settings.unit === unit} onPress={() => setUnit(unit)} />
                ))}
              </View>
              <WeightWheels
                key={settings.unit}
                unit={settings.unit}
                startKg={kg ?? weights[0]?.kg ?? startingKg}
                band={c.surface}
                onChange={setKg}
              />
            </>
          )}
          {step === 3 && (
            <FormGroup>
              <GoalRows settings={settings} />
            </FormGroup>
          )}
          {step === 4 && (
            <FormGroup>
              <AccentPicker
                value={settings.accent}
                onChange={(accent) => updateSetting(db, 'accent', accent)}
              />
            </FormGroup>
          )}
        </Animated.View>

        {last ? (
          <Animated.View entering={FadeIn.duration(200)}>
            <SlideToStart width={width - spacing.lg * 2} onStart={start} />
          </Animated.View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next"
            onPress={next}
            style={({ pressed }) => [styles.next, { backgroundColor: c.accentFill, opacity: pressed ? 0.8 : 1 }]}>
            <Icon ios="arrow.right" android="arrow_forward" color={c.onAccent} />
          </Pressable>
        )}
        <View style={styles.ticks}>
          {steps.map((s, i) => (
            <View
              key={s.scene}
              style={[styles.tick, { backgroundColor: i === step ? c.accent : c.separator }]}
            />
          ))}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, overflow: 'hidden' },
  art: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  artTucked: { justifyContent: 'flex-end' },
  back: { position: 'absolute', left: spacing.md },
  lower: { flex: 1, paddingHorizontal: spacing.lg, alignItems: 'center', gap: spacing.sm },
  curve: { position: 'absolute' },
  mark: { width: 46, height: 46 },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: 22,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: radius.pill,
    marginTop: spacing.xs,
  },
  pillText: { fontSize: 12, fontWeight: '600' },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center' },
  form: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', gap: spacing.sm },
  units: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  input: {
    height: 54,
    borderRadius: radius.input,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    fontSize: 20,
    textAlign: 'center',
  },
  next: {
    width: 60,
    height: 60,
    borderRadius: 20,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticks: { flexDirection: 'row', gap: 5, paddingTop: spacing.sm, height: 26 },
  tick: { width: 3, height: 12, borderRadius: 1.5 },
});
