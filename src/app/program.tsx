import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AiButton, AiCard, AiCycle, AiEyebrow, AiNote, AiRule, AiSentence } from '@/components/ai-card';
import { useAiConsent } from '@/components/ai-consent';
import { AiReport } from '@/components/ai-report';
import { HeadButton } from '@/components/bare-head';
import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { Pill, pillRow, Pills } from '@/components/pills';
import { PressScale } from '@/components/press-scale';
import { radius, spacing, useColors } from '@/constants/theme';
import { applyProgram, listProgramExercises, toAiExercises } from '@/db/program';
import { getAccount } from '@/db/sync';
import { equipments, trainingGoals, type Equipment, type Exercise, type TrainingGoal } from '@/db/types';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import { ApiError } from '@/lib/account';
import { aiBlocked, aiOff, requestProgram } from '@/lib/ai';
import { experiences, MAX_DAYS, MIN_DAYS, type Experience, type Program } from '@/lib/ai-protocol';
import { programSentence } from '@/lib/ai-sentences';
import { weekdayNames } from '@/lib/days';
import { fadeIn } from '@/lib/motion';
import { equipmentLabel, trainingGoalLabel } from '@/lib/labels';
import { noneLeft, offerPlus, type PlusContext } from '@/lib/plus';

const experienceLabel: Record<Experience, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

const dayCounts = Array.from({ length: MAX_DAYS - MIN_DAYS + 1 }, (_, i) => String(MIN_DAYS + i));

/** Weekdays as `Date.getDay` numbers them, Monday first. */
const week = [1, 2, 3, 4, 5, 6, 0];

/** Wellstead Plus: Claude writes templates and a weekly schedule from a few choices; nothing changes until Apply. */
export default function ProgramScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  const [confirm, confirmSheet] = useConfirm();
  const [ask, consentSheet] = useAiConsent();

  const [goal, setGoal] = useState<TrainingGoal | null>(null);
  const [days, setDays] = useState('3');
  const [experience, setExperience] = useState<Experience>('intermediate');
  const [equipment, setEquipment] = useState<Equipment[]>(equipments.filter((e) => e !== 'other'));
  /** While Claude builds: the exercises it chooses from, shuffled, for their names to show. */
  const [building, setBuilding] = useState<Exercise[] | null>(null);
  /** Why the last build failed: the server said so, and nothing was used, or it didn't answer. */
  const [failed, setFailed] = useState<'answered' | 'silent' | null>(null);
  const [proposal, setProposal] = useState<{ program: Program; exercises: Exercise[] } | null>(null);

  if (!settings || signedIn === undefined) return null;
  const chosenGoal = goal ?? settings.training_goal;

  const toggle = (e: Equipment) =>
    setEquipment((chosen) => (chosen.includes(e) ? chosen.filter((x) => x !== e) : [...chosen, e]));

  const build = async () => {
    if (await ask('Build My Program')) await send();
  };
  const send = async (): Promise<void> => {
    setFailed(null);
    const exercises = await listProgramExercises(db, equipment);
    setBuilding(shuffled(exercises));
    try {
      const program = await requestProgram({
        goal: chosenGoal,
        days: Number(days),
        experience,
        exercises: toAiExercises(exercises),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setProposal({ program, exercises });
    } catch (error) {
      // Back to the form first: its sheet is where the refusal is said.
      setBuilding(null);
      if (noneLeft(error)) {
        const context: PlusContext = { from: 'program', days: Number(days), goal: chosenGoal };
        const say = (title: string, message?: string) =>
          confirm({ title, message, action: 'OK', destructive: false, cancel: false });
        if (await offerPlus(error, context, say, 'You’ve used your free program.')) await send();
      } else if (aiBlocked(error)) {
        await confirm({ title: aiOff, action: 'OK', destructive: false, cancel: false });
      } else {
        setFailed(error instanceof ApiError ? 'answered' : 'silent');
      }
    } finally {
      setBuilding(null);
    }
  };

  const apply = async () => {
    if (!proposal) return;
    await applyProgram(db, proposal.program, proposal.exercises);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  const header = (
    <Stack.Screen
      options={{
        title: 'Build My Program',
        headerLeft:
          Platform.OS === 'ios'
            ? () => <HeadButton native icon={{ ios: 'xmark', android: 'close' }} label="Close" onPress={() => router.back()} />
            : undefined,
      }}
    />
  );
  const footerPadding = { paddingBottom: spacing.md + insets.bottom };

  const cardSpace = { marginBottom: insets.bottom + spacing.md };

  if (building) {
    return (
      <View style={styles.fill}>
        {header}
        <AiCard style={[styles.card, cardSpace]}>
          <View style={styles.cardBody}>
            <View style={styles.cardTop}>
              <AiEyebrow label="Building your program" working />
              <AiSentence parts={programSentence(chosenGoal, Number(days), experience, equipment)} rise />
            </View>
            <View style={styles.cardFoot}>
              <AiRule />
              <AiNote>From {building.length} exercises</AiNote>
              <AiCycle names={building.slice(0, 12).map((e) => e.name)} />
            </View>
          </View>
        </AiCard>
      </View>
    );
  }

  if (failed) {
    return (
      <View style={styles.fill}>
        {header}
        <Animated.View entering={fadeIn(200)} style={[styles.card, cardSpace]}>
          <AiCard failed style={styles.fill}>
            <View style={styles.cardBody}>
              <View style={styles.cardTop}>
                {failed === 'answered' && <AiEyebrow label="Nothing was used" />}
                <AiSentence
                  parts={[
                    { text: 'Couldn’t build your program. ', strong: true },
                    { text: failed === 'answered' ? 'Claude didn’t give one back.' : 'Claude didn’t answer in time.' },
                  ]}
                />
              </View>
              <AiButton title="Try Again" onPress={build} />
            </View>
          </AiCard>
        </Animated.View>
        {confirmSheet}
        {consentSheet}
      </View>
    );
  }

  if (proposal) {
    const { program, exercises } = proposal;
    const names = weekdayNames('long');
    return (
      <View style={styles.fill}>
        {header}
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
          <AiCard style={styles.programCard}>
            <View style={styles.cardBody}>
              <AiNote>
                {trainingGoalLabel[chosenGoal]} · {program.week.length} days a week
              </AiNote>
              <Text style={styles.programName}>{program.name}</Text>
            </View>
          </AiCard>

          <View style={[styles.group, { backgroundColor: c.surface }]}>
            {week.map((weekday, i) => {
              const day = program.week.find((d) => d.weekday === weekday);
              return (
                <View
                  key={weekday}
                  style={[
                    styles.row,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
                  ]}>
                  <Text style={[styles.rowLabel, { color: c.text }]}>{names[i]}</Text>
                  <Text style={[styles.rowValue, { color: day ? c.text : c.textSecondary }]}>
                    {day ? program.workouts[day.workout].name : 'Rest'}
                  </Text>
                </View>
              );
            })}
          </View>

          {program.workouts.map((workout, w) => (
            <View key={w} style={styles.workout}>
              <Text style={[styles.workoutName, { color: c.accent }]}>{workout.name}</Text>
              <View style={[styles.group, { backgroundColor: c.surface }]}>
                {workout.exercises.map((e, i) => (
                  <View
                    key={i}
                    style={[
                      styles.row,
                      i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
                    ]}>
                    <Text style={[styles.rowLabel, { color: c.text }]} numberOfLines={1}>
                      {exercises[e.exercise].name}
                    </Text>
                    <Text style={[styles.rowValue, { color: c.textSecondary }]}>
                      {e.seconds == null ? `${e.sets} × ${e.reps}` : `${e.sets} × ${e.seconds} s`}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
          <AiReport kind="program" title="Report This Program" answer={shownProgram(program, exercises)} />
        </ScrollView>
        <View style={[styles.footer, footerPadding]}>
          <Button title="Apply" onPress={apply} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      {header}
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <PhotoCard />
        <Section title="Goal">
          <Pills
            options={trainingGoals.map((value) => ({ value, title: trainingGoalLabel[value] }))}
            value={chosenGoal}
            onChange={setGoal}
          />
        </Section>
        <Section title="Days a Week">
          <Pills round options={dayCounts.map((value) => ({ value, title: value }))} value={days} onChange={setDays} />
        </Section>
        <Section title="Experience">
          <Pills
            options={experiences.map((value) => ({ value, title: experienceLabel[value] }))}
            value={experience}
            onChange={setExperience}
          />
        </Section>
        <Section title="Equipment">
          <View style={pillRow}>
            {equipments.map((e) => (
              <Pill key={e} many title={equipmentLabel[e]} selected={equipment.includes(e)} onPress={() => toggle(e)} />
            ))}
          </View>
        </Section>
      </ScrollView>
      <View style={[styles.footer, footerPadding]}>
        {signedIn ? (
          <GoButton
            kind="build"
            title="Build"
            hushed={equipment.length === 0}
            onPress={() => {
              if (equipment.length > 0) build();
            }}
          />
        ) : (
          <GoButton kind="sign-in" title="Sign In to Build" onPress={() => router.push('/settings')} />
        )}
      </View>
      {confirmSheet}
      {consentSheet}
    </View>
  );
}

/** A copy of `items` in random order. */
function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** From a Photo, by the look of what it reads: a gym's board. */
function PhotoCard() {
  return (
    <PressScale
      scale={0.98}
      accessibilityLabel="From a Photo"
      onPress={() => {
        Haptics.selectionAsync();
        router.push('/photo');
      }}
      style={styles.photo}>
      <Image source={require('../../assets/photo/board.webp')} contentFit="cover" contentPosition="top" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, styles.shade]} />
      <View style={styles.photoWords}>
        <Text style={styles.photoTitle}>From a Photo</Text>
        <Icon ios="camera" android="photo_camera" size={22} weight="medium" color="#FFFFFF" />
      </View>
    </PressScale>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.text }]}>{title}</Text>
      {children}
    </View>
  );
}

/** The program as the screen shows it, each exercise by name: what a report sends. */
function shownProgram(program: Program, exercises: Exercise[]) {
  return {
    ...program,
    workouts: program.workouts.map((w) => ({
      ...w,
      exercises: w.exercises.map((e) => ({ ...e, exercise: exercises[e.exercise]?.name ?? null })),
    })),
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.lg },
  photo: { height: 190, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#1C1C1E' },
  shade: { experimental_backgroundImage: 'linear-gradient(rgba(0,0,0,0) 34%, rgba(0,0,0,0.84) 84%)' },
  photoWords: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  photoTitle: { color: '#FFFFFF', fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 },
  section: { gap: 10 },
  sectionTitle: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  footer: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.sm },
  card: { flex: 1, marginHorizontal: spacing.md, marginTop: spacing.sm },
  cardBody: { flex: 1, justifyContent: 'space-between' },
  cardTop: { gap: 28 },
  cardFoot: { gap: 10 },
  programCard: { height: 196 },
  programName: { color: '#FFFFFF', fontSize: 32, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6 },
  group: { borderRadius: radius.group, borderCurve: 'continuous', overflow: 'hidden' },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowLabel: { flex: 1, fontSize: 17 },
  rowValue: { fontSize: 17 },
  workout: { gap: spacing.sm },
  workoutName: { fontSize: 22, fontWeight: '700' },
});
