import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AiWorking } from '@/components/ai-working';
import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { useConfirm } from '@/components/confirm';
import { Segmented } from '@/components/segmented';
import { radius, spacing, useColors } from '@/constants/theme';
import { applyProgram, listProgramExercises, toAiExercises } from '@/db/program';
import { updateSetting } from '@/db/settings';
import { getAccount } from '@/db/sync';
import { equipments, trainingGoals, type Equipment, type Exercise, type TrainingGoal } from '@/db/types';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import { ApiError } from '@/lib/account';
import { aiConsent, requestProgram } from '@/lib/ai';
import { experiences, MAX_DAYS, MIN_DAYS, type Experience, type Program } from '@/lib/ai-protocol';
import { weekdayNames } from '@/lib/days';
import { equipmentLabel, trainingGoalLabel } from '@/lib/labels';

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

  const [goal, setGoal] = useState<TrainingGoal | null>(null);
  const [days, setDays] = useState('3');
  const [experience, setExperience] = useState<Experience>('intermediate');
  const [equipment, setEquipment] = useState<Equipment[]>(equipments.filter((e) => e !== 'other'));
  const [building, setBuilding] = useState(false);
  const [failed, setFailed] = useState(false);
  const [proposal, setProposal] = useState<{ program: Program; exercises: Exercise[] } | null>(null);

  if (!settings || signedIn === undefined) return null;
  const chosenGoal = goal ?? settings.training_goal;

  const toggle = (e: Equipment) =>
    setEquipment((chosen) => (chosen.includes(e) ? chosen.filter((x) => x !== e) : [...chosen, e]));

  const build = async () => {
    if (!settings.ai_consent) {
      const agreed = await confirm({
        title: aiConsent,
        action: 'Continue',
        destructive: false,
      });
      if (!agreed) return;
      await updateSetting(db, 'ai_consent', true);
    }
    setFailed(false);
    setBuilding(true);
    try {
      const exercises = await listProgramExercises(db, equipment);
      const program = await requestProgram({
        goal: chosenGoal,
        days: Number(days),
        experience,
        exercises: toAiExercises(exercises),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setProposal({ program, exercises });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'no_allowance') {
        await confirm({ title: 'You’ve used your free program.', action: 'OK', destructive: false, cancel: false });
      } else {
        setFailed(true);
      }
    } finally {
      setBuilding(false);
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
        headerRight:
          Platform.OS === 'ios'
            ? () => <Button title="Cancel" size="small" variant="plain" header onPress={() => router.back()} />
            : undefined,
      }}
    />
  );
  const footerPadding = { paddingBottom: spacing.md + insets.bottom };

  if (building) {
    return (
      <View style={styles.fill}>
        {header}
        <AiWorking title="Building Your Program" detail={`${trainingGoalLabel[chosenGoal]} · ${days} Days a Week`} />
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
          <Text style={[styles.programName, { color: c.text }]}>{program.name}</Text>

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
        <Section title="Goal">
          <Segmented
            options={trainingGoals.map((value) => ({ value, title: trainingGoalLabel[value] }))}
            value={chosenGoal}
            onChange={setGoal}
          />
        </Section>
        <Section title="Days a Week">
          <Segmented options={dayCounts.map((value) => ({ value, title: value }))} value={days} onChange={setDays} />
        </Section>
        <Section title="Experience">
          <Segmented
            options={experiences.map((value) => ({ value, title: experienceLabel[value] }))}
            value={experience}
            onChange={setExperience}
          />
        </Section>
        <Section title="Equipment">
          <View style={styles.chips}>
            {equipments.map((e) => (
              <Chip key={e} title={equipmentLabel[e]} selected={equipment.includes(e)} onPress={() => toggle(e)} />
            ))}
          </View>
        </Section>
      </ScrollView>
      <View style={[styles.footer, footerPadding]}>
        {failed && <Text style={[styles.error, { color: c.destructive }]}>Couldn’t build a program. Try again.</Text>}
        {signedIn ? (
          <Button title="Build" disabled={equipment.length === 0} onPress={build} />
        ) : (
          <Button title="Sign In to Build" onPress={() => router.push('/settings')} />
        )}
      </View>
      {confirmSheet}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: c.textSecondary }]}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.lg },
  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', marginLeft: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.sm },
  error: { fontSize: 15, textAlign: 'center' },
  programName: { fontSize: 28, fontWeight: '700' },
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
