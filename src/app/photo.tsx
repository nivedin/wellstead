import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAiConsent } from '@/components/ai-consent';
import { AiReport } from '@/components/ai-report';
import { useConfirm } from '@/components/confirm';
import { GO, GoButton } from '@/components/one/controls';
import { Night } from '@/components/one/paper';
import { Page, PageScroll } from '@/components/page/page';
import { PhotoCamera } from '@/components/photo/camera';
import { FoundWorkout } from '@/components/photo/found';
import { LitPhoto } from '@/components/photo/lit-photo';
import { RoundButton } from '@/components/photo/round-button';
import { FoundWeek } from '@/components/photo/week';
import { PressScale } from '@/components/press-scale';
import { QuietButton } from '@/components/quiet-button';
import { EDGE } from '@/components/tabs/parts';
import { WhiteStatusBar } from '@/components/white-status-bar';
import { getExercise } from '@/db/exercises';
import { applyPasted, listLibrary, saveCopied, spreadWeek, startCopied, toAiExercises } from '@/db/program';
import { getSchedule } from '@/db/schedule';
import type { Settings } from '@/db/settings';
import { getAccount } from '@/db/sync';
import type { Exercise } from '@/db/types';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import { aiBlocked, aiFailed, aiFailure, aiOff, requestPhoto } from '@/lib/ai';
import { shownCopied, writtenName } from '@/lib/copied-text';
import { pickExercises } from '@/lib/exercise-pick';
import { fadeIn, fadeOut } from '@/lib/motion';
import type { Photo } from '@/lib/photo';
import { missingIn, place, settle, settled, type Choices, type Found, type FoundExercise } from '@/lib/photo-found';
import type { Box, PhotoProblem } from '@/lib/photo-protocol';
import { noneLeft, offerPlus } from '@/lib/plus';
import { setStarting, useShownWorkout } from '@/lib/starting';
import { useAskToStop } from '@/lib/use-ask-to-stop';
import { useBack } from '@/lib/use-back';
import { startedPage } from '@/lib/use-begin';

/** How long every line read takes to light, together, and how long they then stay. */
const LIGHTING = 1200;
const LIT = 500;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Why a photo gave nothing: what was wrong with it, or Claude didn't finish, or couldn't be reached. */
type Problem = PhotoProblem | 'answered' | 'silent';

const problems: Record<Problem, string> = {
  unreadable: 'Too hard to read',
  not_program: 'No workout in this photo',
  ...aiFailed,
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
        <WhiteStatusBar />
        <PhotoCamera onPhoto={setPhoto} onClose={() => router.back()} />
      </>
    );
  }
  if (!found) {
    return (
      <Reading
        key={photo.uri}
        photo={photo}
        settings={settings}
        signedIn={signedIn}
        onFound={setFound}
        onAnother={() => setPhoto(null)}
      />
    );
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
  const asking = useConfirm();
  const [confirm, confirmSheet] = asking;
  const [ask, consentSheet] = useAiConsent();
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [lit, setLit] = useState<{ boxes: Box[]; exercises: number } | null>(null);
  const isOpen = useAskToStop(reading, asking, { title: 'Stop reading?', cancel: 'Keep Reading' });

  const read = async () => {
    if (await ask('From a Photo')) await send();
  };
  const send = async (): Promise<void> => {
    setProblem(null);
    setReading(true);
    try {
      const library = await listLibrary(db);
      const { data, width, height } = photo;
      const program = await requestPhoto({
        photo: data,
        width,
        height,
        unit: settings.unit,
        exercises: toAiExercises(library),
      });
      if (!isOpen()) return;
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
        if (!isOpen()) return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await wait(LIT);
      if (isOpen()) onFound({ program, library });
    } catch (error) {
      if (!isOpen()) return;
      const say = (title: string, message?: string) =>
        confirm({ title, message, action: 'OK', destructive: false, cancel: false });
      if (noneLeft(error)) {
        if (await offerPlus(error, { from: 'photo' }, say, 'You’ve used your free photo.')) await send();
      } else if (aiBlocked(error)) await say(aiOff);
      else setProblem(await aiFailure(db, error));
    } finally {
      if (isOpen()) setReading(false);
    }
  };

  // Read as soon as it's taken. Signed out, that waits for its button: signing in is done on a page over this one, where
  // nothing here can ask.
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    if (signedIn) read();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each photo
  }, []);

  const retry = problem === 'answered' || problem === 'silent';
  const idle = !reading && !problem;
  return (
    <View style={styles.dark}>
      <WhiteStatusBar />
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
          <Animated.Text
            entering={fadeIn(200)}
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={styles.problem}>
            {problems[problem]}
          </Animated.Text>
        )}
        {(problem || idle) && (
          <Night value>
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
          </Night>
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
  const insets = useSafeAreaInsets();
  const active = useShownWorkout();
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
  const back = () => {
    if (looking) setLooking(false);
    else if (opened !== null) setOpened(null);
    else router.back();
  };
  useBack(back, looking || opened !== null);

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
  /** Runs once, then leaves for where it's to be seen: the Workout tab, and over it the page `keep` gives back. */
  const leave = async (keep: () => Promise<Href | null>) => {
    if (saving.current) return;
    saving.current = true;
    try {
      const over = await keep();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.dismissTo('/train');
      if (over) router.push(over);
    } catch (error) {
      setStarting(false);
      throw error;
    } finally {
      saving.current = false;
    }
  };
  const chosen = (exercises: FoundExercise[]) => exercises.map((e) => e.exercise as Exercise);
  const saved = settled(program, workouts);
  const start = () =>
    leave(async () => {
      setStarting(true);
      await startCopied(db, saved.workouts[0], chosen(workouts[0]));
      return startedPage(db);
    });
  const save = () =>
    leave(async () => {
      await saveCopied(db, saved.workouts[0], chosen(workouts[0]));
      return null;
    });
  const saveAll = () =>
    leave(async () => {
      await applyPasted(db, saved, workouts.map(chosen), schedule ? days : null);
      return null;
    });

  const missing = workouts.map(missingIn);
  const left = missing.reduce((sum, n) => sum + n, 0);
  const chooseNext = () => {
    const w = missing.findIndex((n) => n > 0);
    if (several && opened === null) setOpened(w);
    else
      choose(
        opened ?? 0,
        workouts[opened ?? 0].findIndex((e) => e.exercise === null),
      );
  };
  const shown = several ? opened : 0;
  const here = shown === null ? left : missing[shown];

  return (
    <Animated.View entering={fadeIn(260)} style={styles.dark}>
      <Page
        over={false}
        leave={opened === null ? 'close' : 'back'}
        onLeave={back}
        title={shown === null ? program.name : program.workouts[shown].name}
        actions={
          <PressScale scale={0.94} accessibilityLabel="Your Photo" onPress={() => setLooking(true)}>
            <Image source={photo.uri} contentFit="cover" style={styles.thumbnail} />
          </PressScale>
        }
        foot={
          <View style={styles.buttons}>
            {here > 0 ? (
              <GoButton
                kind="choose"
                title={`Choose ${here} ${here === 1 ? 'Exercise' : 'Exercises'}`}
                onPress={chooseNext}
              />
            ) : several && opened !== null ? (
              <GoButton kind="back" title="Done" onPress={back} />
            ) : several ? (
              <GoButton kind="save" title={`Save ${program.workouts.length} Templates`} onPress={saveAll} />
            ) : active ? (
              <GoButton kind="save" title="Save Template" onPress={save} />
            ) : (
              <>
                <GoButton kind="start" title="Start Workout" onPress={start} />
                <QuietButton title="Save Template" onPress={save} />
              </>
            )}
          </View>
        }>
        <StatusBar style="auto" />
        <PageScroll key={shown ?? 'week'} showsVerticalScrollIndicator={false}>
          <Animated.View entering={fadeIn(200)}>
            {shown === null ? (
              <FoundWeek
                program={saved}
                workouts={workouts}
                days={days}
                schedule={schedule}
                onSchedule={setWanted}
                onOpen={setOpened}
              />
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
              <AiReport
                kind="photo"
                title="Report This Workout"
                answer={shownCopied(
                  saved,
                  workouts.map((list) => list.map((e) => e.exercise)),
                )}
                style={styles.report}
              />
            )}
          </Animated.View>
        </PageScroll>
      </Page>
      {/* Over the page, which stays as it was left. */}
      {looking && (
        <Animated.View entering={fadeIn(200)} exiting={fadeOut(150)} style={[StyleSheet.absoluteFill, styles.dark]}>
          <WhiteStatusBar />
          <LitPhoto photo={photo} dim={1} />
          {/* The clock is white, and most boards are too. */}
          <View style={[styles.top, { height: insets.top + 110 }]} />
          <View style={[styles.close, { top: insets.top + 6 }]}>
            <RoundButton icon={{ ios: 'xmark', android: 'close' }} label="Close Photo" onPress={back} />
          </View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dark: { flex: 1, backgroundColor: '#000000' },
  close: { position: 'absolute', left: EDGE },
  report: { marginTop: 32, marginLeft: EDGE },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: EDGE },
  shade: { paddingTop: 120, experimental_backgroundImage: 'linear-gradient(rgba(0,0,0,0), rgba(0,0,0,0.86) 110px)' },
  top: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    experimental_backgroundImage: 'linear-gradient(rgba(0,0,0,0.5), rgba(0,0,0,0))',
    pointerEvents: 'none',
  },
  reading: { height: 2 * GO + 12, alignItems: 'center', justifyContent: 'center' },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  number: { color: '#FFFFFF', fontSize: 48, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  counted: { color: 'rgba(255,255,255,0.7)', fontSize: 22, fontWeight: '600' },
  doing: { color: '#FFFFFF', fontSize: 22, fontWeight: '600' },
  problem: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.4,
    textAlign: 'center',
    marginBottom: 32,
  },
  buttons: { gap: 12 },
  thumbnail: { width: 48, height: 48, borderRadius: 14, marginRight: 12 },
});
