import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAiConsent } from '@/components/ai-consent';
import { AiReport } from '@/components/ai-report';
import { Stopped, Working } from '@/components/ai-work';
import { useConfirm } from '@/components/confirm';
import { FormCheck, FormDay, FormFact, FormGroup, FormRow } from '@/components/form';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Page, PageHeading, PageScroll } from '@/components/page/page';
import { PressScale } from '@/components/press-scale';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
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

const dayCounts = Array.from({ length: MAX_DAYS - MIN_DAYS + 1 }, (_, i) => MIN_DAYS + i);

/** Weekdays as `Date.getDay` numbers them, Monday first. */
const week = [1, 2, 3, 4, 5, 6, 0];

/** Wellstead Plus: Claude writes templates and a weekly schedule from a few choices; nothing changes until Apply. */
export default function ProgramScreen() {
  const db = useSQLiteContext();
  const paper = usePaper();
  const settings = useSettings();
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  const [confirm, confirmSheet] = useConfirm();
  const [ask, consentSheet] = useAiConsent();

  const [goal, setGoal] = useState<TrainingGoal | null>(null);
  const [days, setDays] = useState(3);
  const [experience, setExperience] = useState<Experience>('intermediate');
  const [equipment, setEquipment] = useState<Equipment[]>(equipments.filter((e) => e !== 'other'));
  /** While Claude builds: the exercises it chooses from, shuffled, for their names to show. */
  const [building, setBuilding] = useState<Exercise[] | null>(null);
  /** Why the last build failed: the server said so, and nothing was used, or it didn't answer. */
  const [failed, setFailed] = useState<'answered' | 'silent' | null>(null);
  const [proposal, setProposal] = useState<{ program: Program; exercises: Exercise[] } | null>(null);

  if (!settings || signedIn === undefined) return <Shell />;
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
        days,
        experience,
        exercises: toAiExercises(exercises),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setProposal({ program, exercises });
    } catch (error) {
      // Back to the form first: its sheet is where the refusal is said.
      setBuilding(null);
      if (noneLeft(error)) {
        const context: PlusContext = { from: 'program', days, goal: chosenGoal };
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

  if (building) {
    return (
      <Shell>
        <Working
          label="Building your program"
          lines={[programSentence(chosenGoal, days, experience, equipment)]}
          from={`From ${building.length} exercises`}
          names={building.slice(0, 12).map((e) => e.name)}
        />
      </Shell>
    );
  }

  if (failed) {
    return (
      <Shell foot={<GoButton kind="again" title="Try Again" onPress={build} />}>
        <Stopped
          note={failed === 'answered' ? 'Nothing was used' : undefined}
          parts={[
            { text: 'Couldn’t build your program. ', strong: true },
            { text: failed === 'answered' ? 'Claude didn’t give one back.' : 'Claude didn’t answer in time.' },
          ]}
        />
        {confirmSheet}
        {consentSheet}
      </Shell>
    );
  }

  if (proposal) {
    const { program, exercises } = proposal;
    const names = weekdayNames('long');
    return (
      <Shell title={program.name} foot={<GoButton kind="apply" title="Apply" onPress={apply} />}>
        <Animated.View entering={fadeIn(260)} style={styles.fill}>
          <PageScroll>
            <PageHeading title={program.name}>
              <Text style={[words.text, styles.under, { color: paper.dim }]}>
                {trainingGoalLabel[chosenGoal]} · {program.week.length} days a week
              </Text>
            </PageHeading>
            <FormGroup style={styles.first}>
              {week.map((weekday, i) => {
                const day = program.week.find((d) => d.weekday === weekday);
                return <FormDay key={weekday} day={names[i]} workout={day && program.workouts[day.workout].name} />;
              })}
            </FormGroup>
            {program.workouts.map((workout, w) => (
              <FormGroup key={w} title={workout.name}>
                {workout.exercises.map((e, i) => (
                  <FormFact
                    key={i}
                    told="label"
                    label={exercises[e.exercise].name}
                    value={e.seconds == null ? `${e.sets} × ${e.reps}` : `${e.sets} × ${e.seconds} s`}
                  />
                ))}
              </FormGroup>
            ))}
            <AiReport
              kind="program"
              title="Report This Program"
              answer={shownProgram(program, exercises)}
              style={styles.report}
            />
          </PageScroll>
        </Animated.View>
      </Shell>
    );
  }

  return (
    <Shell
      foot={
        signedIn ? (
          <GoButton kind="build" title="Build" disabled={equipment.length === 0} onPress={build} />
        ) : (
          <GoButton kind="sign-in" title="Sign In to Build" onPress={() => router.push('/settings')} />
        )
      }>
      <PageScroll>
        <PageHeading title={TITLE} />
        <PhotoCard />
        <FormGroup style={styles.choices}>
          <Choice
            label="Goal"
            options={trainingGoals.map((value) => ({ value, title: trainingGoalLabel[value] }))}
            value={chosenGoal}
            onChange={setGoal}
          />
          <Choice
            label="Days a Week"
            options={dayCounts.map((value) => ({ value, title: String(value) }))}
            value={days}
            onChange={setDays}
          />
          <Choice
            label="Experience"
            options={experiences.map((value) => ({ value, title: experienceLabel[value] }))}
            value={experience}
            onChange={setExperience}
          />
        </FormGroup>
        <FormGroup title="Equipment">
          {equipments.map((e) => (
            <FormCheck key={e} label={equipmentLabel[e]} on={equipment.includes(e)} onPress={() => toggle(e)} />
          ))}
        </FormGroup>
      </PageScroll>
      {confirmSheet}
      {consentSheet}
    </Shell>
  );
}

const TITLE = 'Build My Program';

/** The page itself, whatever it's at. */
function Shell({ title = TITLE, foot, children }: { title?: string; foot?: ReactNode; children?: ReactNode }) {
  return (
    <Page over leave="close" title={title} foot={foot}>
      {children}
    </Page>
  );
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
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={styles.photoTitle}>
          From a Photo
        </Text>
        <Icon ios="camera" android="photo_camera" size={24} weight="medium" color="#FFFFFF" />
      </View>
    </PressScale>
  );
}

type ChoiceProps<T> = { label: string; options: { value: T; title: string }[]; value: T; onChange: (value: T) => void };

/** Something to choose one of. */
function Choice<T extends string | number>({ label, options, value, onChange }: ChoiceProps<T>) {
  const chosen = options.find((option) => option.value === value);
  return (
    <Menu
      fill
      title={label}
      label={`${label}, ${chosen?.title}`}
      actions={options.map((option) => ({
        title: option.title,
        selected: option === chosen,
        onPress: () => onChange(option.value),
      }))}>
      <FormRow wide label={label} value={chosen?.title} />
    </Menu>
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
  under: { marginTop: 4 },
  first: { marginTop: 14 },
  photo: {
    height: 190,
    marginTop: 20,
    marginHorizontal: EDGE,
    borderRadius: 28,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: '#1C1C1E',
  },
  /** The writing's gone where the title begins. */
  shade: { experimental_backgroundImage: 'linear-gradient(rgba(0,0,0,0) 26%, rgba(0,0,0,0.95) 72%)' },
  photoWords: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  photoTitle: { color: '#FFFFFF', fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.6 },
  choices: { marginTop: 24 },
  report: { marginTop: 32, marginLeft: EDGE },
});
