import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAiConsent } from '@/components/ai-consent';
import { AiReport } from '@/components/ai-report';
import { BARE_HEAD, BareHead } from '@/components/bare-head';
import { useConfirm } from '@/components/confirm';
import { GO, GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { PhotoCamera } from '@/components/photo/camera';
import { FoundWorkout } from '@/components/photo/found';
import { LitPhoto } from '@/components/photo/lit-photo';
import { RoundButton } from '@/components/photo/round-button';
import { FoundWeek } from '@/components/photo/week';
import { PressScale } from '@/components/press-scale';
import { QuietButton } from '@/components/quiet-button';
import { spacing } from '@/constants/theme';
import { getExercise } from '@/db/exercises';
import { applyPasted, listLibrary, saveCopied, spreadWeek, startCopied, toAiExercises } from '@/db/program';
import { getSchedule } from '@/db/schedule';
import type { Settings } from '@/db/settings';
import { getAccount } from '@/db/sync';
import type { Exercise } from '@/db/types';
import { accountTables, useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import { ApiError } from '@/lib/account';
import { aiBlocked, aiOff, requestPhoto } from '@/lib/ai';
import { shownCopied, writtenName } from '@/lib/copied-text';
import { pickExercises } from '@/lib/exercise-pick';
import { fadeIn, fadeOut } from '@/lib/motion';
import type { Photo } from '@/lib/photo';
import { missingIn, place, settle, settled, type Choices, type Found, type FoundExercise } from '@/lib/photo-found';
import type { Box, PhotoProblem } from '@/lib/photo-protocol';
import { noneLeft, offerPlus } from '@/lib/plus';

/** How long every line read takes to light, together, and how long they then stay. */
const LIGHTING = 1200;
const LIT = 500;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Why a photo gave nothing: what was wrong with it, or Claude didn't finish, or couldn't be reached. */
type Problem = PhotoProblem | 'answered' | 'silent';

const problems: Record<Problem, string> = {
  unreadable: 'Too hard to read',
  not_program: 'No workout in this photo',
  answered: 'Claude didn’t finish. Nothing was used.',
  silent: 'Couldn’t reach Claude',
};

/** From a Photo: a gym's board, a page or a screenshot, which Claude reads into workouts to start or save. */
export default function PhotoScreen() {
  const settings = useSettings();
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  if (!settings || signedIn === undefined) return <View style={styles.dark} />;
  if (!photo) {
    return (
      <>
        <StatusBar style="light" />
        <PhotoCamera onPhoto={setPhoto} onClose={() => router.back()} />
      </>
    );
  }
  if (!found) {
    return <Reading key={photo.uri} photo={photo} settings={settings} signedIn={signedIn} onFound={setFound} onAnother={() => setPhoto(null)} />;
  }
  return <Result photo={photo} found={found} settings={settings} />;
}

type ReadingProps = {
  photo: Photo;
  settings: Settings;
  signedIn: boolean;
  onFound: (found: Found) => void;
  onAnother: () => void;
};

/** The photo while Claude reads it: dimmed, then each line it read lit in turn; or why there's nothing. */
function Reading({ photo, settings, signedIn, onFound, onAnother }: ReadingProps) {
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const [confirm, confirmSheet] = useConfirm();
  const [ask, consentSheet] = useAiConsent();
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [lit, setLit] = useState<{ boxes: Box[]; exercises: number } | null>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const read = async () => {
    if (await ask('From a Photo')) await send();
  };
  const send = async (): Promise<void> => {
    setProblem(null);
    setReading(true);
    try {
      const library = await listLibrary(db);
      const { data, width, height } = photo;
      const program = await requestPhoto({ photo: data, width, height, unit: settings.unit, exercises: toAiExercises(library) });
      if (!open.current) return;
      if (typeof program === 'string') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setProblem(program);
        return;
      }
      const lines = program.workouts.flatMap((w) => [
        { box: w.box, exercise: false },
        ...w.exercises.map((e) => ({ box: e.box, exercise: true })),
      ]);
      const boxes: Box[] = [];
      let exercises = 0;
      for (const line of lines) {
        if (line.box) boxes.push(line.box);
        if (line.exercise) exercises++;
        setLit({ boxes: [...boxes], exercises });
        await wait(LIGHTING / lines.length);
        if (!open.current) return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await wait(LIT);
      if (open.current) onFound({ program, library });
    } catch (error) {
      if (!open.current) return;
      const say = (title: string, message?: string) =>
        confirm({ title, message, action: 'OK', destructive: false, cancel: false });
      if (noneLeft(error)) {
        if (await offerPlus(error, { from: 'photo' }, say, 'You’ve used your free photo.')) await send();
      } else if (aiBlocked(error)) await say(aiOff);
      else setProblem(error instanceof ApiError ? 'answered' : 'silent');
    } finally {
      if (open.current) setReading(false);
    }
  };

  // Read as soon as it's taken; signed out, once that's done.
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current || !signedIn) return;
    begun.current = true;
    read();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each photo
  }, [signedIn]);

  const retry = problem === 'answered' || problem === 'silent';
  const idle = !reading && !problem;
  return (
    <View style={styles.dark}>
      <StatusBar style="light" />
      <LitPhoto photo={photo} dim={problem && !retry ? 0.62 : 0.34} lit={lit?.boxes} />
      <View style={[styles.close, { top: insets.top + 6 }]}>
        <RoundButton icon={{ ios: 'xmark', android: 'close' }} label="Close" onPress={() => router.back()} />
      </View>
      <View style={[styles.foot, styles.shade, { paddingBottom: footSpace(insets.bottom) }]}>
        {reading && (
          <View style={styles.reading} accessible accessibilityLiveRegion="polite">
            {lit ? (
              <View style={styles.count}>
                <Text style={styles.number}>{lit.exercises}</Text>
                <Text style={styles.counted}>{lit.exercises === 1 ? 'exercise' : 'exercises'}</Text>
              </View>
            ) : (
              <Animated.Text entering={fadeIn(260)} exiting={fadeOut(120)} style={styles.doing}>
                Reading your photo
              </Animated.Text>
            )}
          </View>
        )}
        {problem && (
          <Animated.Text entering={fadeIn(200)} accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.problem}>
            {problems[problem]}
          </Animated.Text>
        )}
        {(problem || idle) && (
          <Animated.View entering={fadeIn(200)} style={styles.buttons}>
            {problem && !retry ? (
              <>
                <GoButton kind="another" title="Take Another" onPress={onAnother} />
                <QuietButton title="Paste Text" onPress={() => router.replace('/paste')} />
              </>
            ) : (
              <>
                {signedIn ? (
                  <GoButton kind="read" title={retry ? 'Try Again' : 'Read Photo'} onPress={read} />
                ) : (
                  <GoButton kind="sign-in" title="Sign In to Read" onPress={() => router.push('/settings')} />
                )}
                <QuietButton title="Take Another" onPress={onAnother} />
              </>
            )}
          </Animated.View>
        )}
      </View>
      {confirmSheet}
      {consentSheet}
    </View>
  );
}

const footSpace = (inset: number) => Math.max(inset + 6, 24);

/** What was read, to check and then start or save. Nothing's kept until one of those. */
function Result({ photo, found, settings }: { photo: Photo; found: Found; settings: Settings }) {
  const db = useSQLiteContext();
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  const active = useActiveWorkout();
  const { program, library } = found;
  const several = program.workouts.length > 1;
  const [choices, setChoices] = useState<Choices>({ other: [], picked: {} });
  const workouts = settle(found, choices);
  /** The workout looked at, of several. */
  const [opened, setOpened] = useState<number | null>(null);
  const [looking, setLooking] = useState(false);

  // On from the start only where the board says which days, and there's no week of their own it would replace.
  const planned = useQuery(async (db) => (await getSchedule(db)).size > 0, [], { tables: ['schedule'] });
  const [wanted, setWanted] = useState<boolean | null>(null);
  const schedule = wanted ?? (program.week.length > 0 && planned === false);
  const days = program.week.length > 0 ? program.week : spreadWeek(program.workouts.length);

  // Back from one of several workouts, or from the photo, is to where it was opened.
  const inside = looking || opened !== null;
  const back = () => {
    if (looking) setLooking(false);
    else if (opened !== null) setOpened(null);
    else router.back();
  };
  useEffect(() => {
    if (!inside) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setLooking(false);
      if (!looking) setOpened(null);
      return true;
    });
    return () => sub.remove();
  }, [inside, looking]);

  const choose = (w: number, i: number) =>
    pickExercises(
      async ([id]) => {
        const exercise = id ? await getExercise(db, id) : null;
        if (exercise) setChoices((now) => ({ ...now, picked: { ...now.picked, [place(w, i)]: exercise } }));
      },
      { search: writtenName(program.workouts[w].exercises[i].line) },
    );
  const readAs = (w: number, i: number, other: boolean) =>
    setChoices((now) => {
      const at = place(w, i);
      const picked = { ...now.picked };
      // Which exercise it is was in doubt: this answers that, whatever was chosen before.
      if (program.workouts[w].exercises[i].unsure?.what === 'exercise') delete picked[at];
      return { other: other ? [...new Set([...now.other, at])] : now.other.filter((p) => p !== at), picked };
    });

  const saving = useRef(false);
  /** Runs once, then leaves for where it's to be seen. */
  const leave = async (keep: () => Promise<unknown>, on: () => void) => {
    if (saving.current) return;
    saving.current = true;
    try {
      await keep();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.dismissTo('/train');
      on();
    } finally {
      saving.current = false;
    }
  };
  const chosen = (exercises: FoundExercise[]) => exercises.map((e) => e.exercise as Exercise);
  const saved = settled(program, workouts);
  const start = () => leave(() => startCopied(db, saved.workouts[0], chosen(workouts[0])), () => router.push('/workout'));
  const save = () => leave(() => saveCopied(db, saved.workouts[0], chosen(workouts[0])), () => {});
  const saveAll = () => leave(() => applyPasted(db, saved, workouts.map(chosen), schedule ? days : null), () => {});

  const missing = workouts.map(missingIn);
  const left = missing.reduce((sum, n) => sum + n, 0);
  const chooseNext = () => {
    const w = missing.findIndex((n) => n > 0);
    if (several && opened === null) setOpened(w);
    else choose(opened ?? 0, workouts[opened ?? 0].findIndex((e) => e.exercise === null));
  };
  const shown = several ? opened : 0;
  const here = shown === null ? left : missing[shown];
  const two = !several && here === 0 && !active;
  const foot = GO * (two ? 2 : 1) + (two ? 12 : 0) + footSpace(insets.bottom);

  if (looking) {
    return (
      <View style={styles.dark}>
        <StatusBar style="light" />
        <LitPhoto photo={photo} dim={1} />
        <View style={[styles.close, { top: insets.top + 6 }]}>
          <RoundButton icon={{ ios: 'xmark', android: 'close' }} label="Close Photo" onPress={back} />
        </View>
      </View>
    );
  }

  return (
    <Animated.View entering={fadeIn(260)} style={[styles.page, { backgroundColor: paper.page }]}>
      <StatusBar style="auto" />
      <ScrollView
        key={shown ?? 'week'}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + BARE_HEAD + 12, paddingBottom: foot + 40 }]}>
        <Animated.View entering={fadeIn(200)}>
          {shown === null ? (
            <FoundWeek program={saved} workouts={workouts} days={days} schedule={schedule} onSchedule={setWanted} onOpen={setOpened} />
          ) : (
            <FoundWorkout
              photo={photo}
              workout={program.workouts[shown]}
              exercises={workouts[shown]}
              library={library}
              unit={settings.unit}
              other={program.workouts[shown].exercises.map((_, i) => choices.other.includes(place(shown, i)))}
              onOther={(i, other) => readAs(shown, i, other)}
              onChoose={(i) => choose(shown, i)}
            />
          )}
          {(shown === null || !several) && (
            <View style={styles.report}>
              <AiReport kind="photo" title="Report This Workout" answer={shownCopied(saved, workouts.map((list) => list.map((e) => e.exercise)))} />
            </View>
          )}
        </Animated.View>
      </ScrollView>

      <View
        pointerEvents="box-none"
        style={[
          styles.foot,
          styles.over,
          {
            paddingBottom: footSpace(insets.bottom),
            experimental_backgroundImage: `linear-gradient(${paper.page}00, ${paper.page} 40px)`,
          },
        ]}>
        <View style={styles.buttons}>
          {here > 0 ? (
            <GoButton kind="choose" title={`Choose ${here} ${here === 1 ? 'Exercise' : 'Exercises'}`} onPress={chooseNext} />
          ) : several && opened !== null ? (
            <GoButton kind="back" title="Done" onPress={back} />
          ) : several ? (
            <GoButton kind="save" title={`Save ${program.workouts.length} Templates`} onPress={saveAll} />
          ) : active ? (
            <GoButton kind="save" title="Save Template" onPress={save} />
          ) : (
            <>
              <GoButton kind="start" title="Start Workout" onPress={start} />
              <QuietButton title="Save Template" onPress={save} style={{ backgroundColor: paper.hush }} />
            </>
          )}
        </View>
      </View>

      <BareHead
        onClose={back}
        back={opened !== null}
        right={
          <PressScale scale={0.94} accessibilityLabel="Your Photo" onPress={() => setLooking(true)}>
            <Image source={photo.uri} contentFit="cover" style={styles.thumbnail} />
          </PressScale>
        }
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dark: { flex: 1, backgroundColor: '#000000' },
  page: { flex: 1 },
  content: { paddingHorizontal: 20 },
  close: { position: 'absolute', left: 20 },
  /** Its own padding is a card's; here there's none. */
  report: { marginLeft: -spacing.md, marginTop: spacing.lg },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20 },
  over: { paddingTop: 40 },
  shade: { paddingTop: 120, experimental_backgroundImage: 'linear-gradient(rgba(0,0,0,0), rgba(0,0,0,0.86) 110px)' },
  reading: { height: 2 * GO + 12, alignItems: 'center', justifyContent: 'center' },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  number: { color: '#FFFFFF', fontSize: 48, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  counted: { color: 'rgba(255,255,255,0.7)', fontSize: 22, fontWeight: '600' },
  doing: { color: '#FFFFFF', fontSize: 22, fontWeight: '600' },
  problem: { color: '#FFFFFF', fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center', marginBottom: 32 },
  buttons: { gap: 12 },
  thumbnail: { width: 48, height: 48, borderRadius: 14, marginRight: 12 },
});
