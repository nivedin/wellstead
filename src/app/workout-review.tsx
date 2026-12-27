import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAiConsent, type Allowed } from '@/components/ai-consent';
import { useAiReport } from '@/components/ai-report';
import { useConfirm } from '@/components/confirm';
import { FormSwitch } from '@/components/form';
import { Icon } from '@/components/icon';
import { GO, GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { More, Page, PageScroll, usePage } from '@/components/page/page';
import { EDGE, Section, words } from '@/components/tabs/parts';
import { Brief, WORD_MS } from '@/components/workout-review/brief';
import { Detail } from '@/components/workout-review/detail';
import { Figure } from '@/components/workout-review/figure';
import { Lines } from '@/components/workout-review/lines';
import { useColors } from '@/constants/theme';
import { getWorkoutWork } from '@/db/recommend';
import type { Settings } from '@/db/settings';
import { getAccount } from '@/db/sync';
import type { TemplateDraft } from '@/db/templates';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import {
  getWorkoutFacts,
  getWorkoutReview,
  keepWorkoutReview,
  saveWorkoutChanges,
  toKeep,
  undoWorkoutChanges,
  type KeptReview,
  type WorkoutFacts,
} from '@/db/workout-review';
import { getWorkoutDetail, type WorkoutDetail } from '@/db/workouts';
import { ApiError } from '@/lib/account';
import { aiBlocked, aiOff, requestWorkoutReview } from '@/lib/ai';
import { withoutEquipment } from '@/lib/labels';
import { fadeIn, fadeOut } from '@/lib/motion';
import { noneLeft, offerPlus } from '@/lib/plus';
import { useWorkoutHeart } from '@/lib/use-workout-heart';
import { fromHealth, readWorkoutHeart } from '@/lib/workout-heart';
import { briefWords, changeWords, showExercise, showWorkout } from '@/lib/workout-review';

/** How long all the exercises take to come in while Claude reads, and the least and most for one. */
const LISTED = 2400;
const LINE_MS = [160, 520];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * AI Review: Claude reads a finished workout against the times before, and says how it went and what to change next
 * time in a few large sentences. Kept on this phone, so opening it again shows it as it was. `allowed` when what may
 * be read was just asked: it begins at once.
 */
export default function WorkoutReviewScreen() {
  const { id, allowed } = useLocalSearchParams<{ id: string; allowed?: 'heart' | 'only' }>();
  const settings = useSettings();
  const data = useQuery(
    async (db) => {
      const workout = await getWorkoutDetail(db, id);
      const facts = workout && (await getWorkoutFacts(db, id, null));
      return facts && { workout, facts, work: await getWorkoutWork(db, id) };
    },
    [id],
    { tables: ['workout', 'workout_exercise', 'workout_set', 'template'], keep: true },
  );
  const kept = useQuery((db) => getWorkoutReview(db, id), [id], { tables: ['workout_review'], keep: true });
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });

  // Deleted meanwhile, or with nothing done in it.
  const gone = data === null;
  useEffect(() => {
    if (gone && router.canGoBack()) router.back();
  }, [gone]);

  if (!data || !settings || kept === undefined || signedIn === undefined)
    return <Page over={false} leave="close" title="" />;
  return <Review {...data} kept={kept} settings={settings} signedIn={signedIn} allowed={allowed} />;
}

/** The body goes into the page at its foot, and what's under it starts there. */
const LAP = 14;

type Props = {
  workout: WorkoutDetail;
  facts: WorkoutFacts;
  work: Awaited<ReturnType<typeof getWorkoutWork>>;
  kept: KeptReview | null;
  settings: Settings;
  signedIn: boolean;
  allowed?: 'heart' | 'only';
};

function Review({ workout, facts, work, kept, settings, signedIn, allowed }: Props) {
  const db = useSQLiteContext();
  const paper = usePaper();
  const { width, height } = useWindowDimensions();
  const heart = useWorkoutHeart(workout, settings);
  const [confirm, confirmSheet] = useConfirm();
  const [ask, consentSheet] = useAiConsent();

  const { request, exercises } = facts;
  const name = request.name;
  const count = request.exercises.length;

  /** Set while Claude reads: how many exercises have come in. */
  const [reading, setReading] = useState<number | null>(allowed && signedIn && kept === null ? 0 : null);
  const [failed, setFailed] = useState<'answered' | 'silent' | null>(null);
  /** Just written, its words come in one by one, and stay once they have; a tap, or opening it later, shows them all. */
  const [coming, setComing] = useState<'whole' | 'rising' | 'risen'>('whole');
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const read = async (may: Allowed): Promise<void> => {
    setFailed(null);
    setReading(0);
    let over = false;
    const listed = (async () => {
      const step = Math.min(Math.max(LISTED / count, LINE_MS[0]), LINE_MS[1]);
      for (let n = 1; n <= count && !over; n++) {
        setReading(n);
        await wait(step);
      }
      if (!over) setReading(count + 1);
    })();
    try {
      const samples =
        may.heart && (!fromHealth || settings.health_connected) ? await readWorkoutHeart(db, workout) : null;
      const told = await getWorkoutFacts(db, workout.id, samples);
      if (!told) return;
      const review = await requestWorkoutReview(told.request);
      await listed;
      if (open.current) {
        setComing('rising');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      // Kept even if the page was closed meanwhile: it was asked for, and it counted.
      await keepWorkoutReview(db, workout.id, toKeep(review, told));
    } catch (error) {
      over = true;
      if (!open.current) return;
      setReading(null);
      const say = (title: string, message?: string) =>
        confirm({ title, message, action: 'OK', destructive: false, cancel: false });
      if (noneLeft(error)) {
        if (await offerPlus(error, { from: 'workout', name }, say, 'You’ve used your free AI Review.')) await read(may);
        else if (open.current) router.back();
      } else if (aiBlocked(error)) {
        await say(aiOff);
        router.back();
      } else {
        setFailed(error instanceof ApiError ? 'answered' : 'silent');
      }
    }
  };

  const start = async () => {
    const may = await ask('AI Review', { heart: heart !== null });
    if (may) await read(may);
  };

  const begin = useEffectEvent(() => {
    if (allowed && signedIn && kept === null) read({ heart: allowed === 'heart' });
  });
  useEffect(() => {
    // After this pass: the first thing it does is say it's reading.
    const timer = setTimeout(begin, 0);
    return () => clearTimeout(timer);
  }, []);

  // The brief as it comes in: the body shows what each sentence is about, then the whole workout.
  const said = useMemo(() => (kept ? briefWords(kept.review.sentences) : []), [kept]);
  const [sentence, setSentence] = useState(0);
  const writing = coming === 'rising' && kept !== null;
  const length = said.length;
  useEffect(() => {
    if (!writing) return;
    const timers = said.flatMap((w, i) =>
      i > 0 && w.sentence !== said[i - 1].sentence ? [setTimeout(() => setSentence(w.sentence), i * WORD_MS)] : [],
    );
    timers.push(setTimeout(() => setComing('risen'), length * WORD_MS + 420));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each brief: its words don't change
  }, [writing, length]);

  const whole = useMemo(() => showWorkout(work), [work]);
  const each = useMemo(() => exercises.map(({ exercise }) => showExercise(exercise)), [exercises]);
  const sides = useMemo(() => [...new Set([whole, ...each].map((s) => s.figure))], [whole, each]);
  const placeOf = (i: number | null | undefined) =>
    i == null || !kept ? -1 : exercises.findIndex(({ exercise }) => exercise.id === kept.exercises[i]?.id);
  const shown = writing
    ? (each[placeOf(kept.review.sentences[sentence]?.exercise)] ?? whole)
    : kept === null && reading !== null && reading > 0 && reading <= count
      ? each[reading - 1]
      : whole;

  // What to change next time, while its template is there to change.
  const changes = kept && request.changeable ? kept.review.changes : [];
  const [off, setOff] = useState<number[]>([]);
  const chosen = changes.map((_, i) => i).filter((i) => !off.includes(i));
  const saved = kept?.saved ?? [];
  const [before, setBefore] = useState<TemplateDraft | null>(null);
  const save = async () => {
    const draft = await saveWorkoutChanges(db, workout.id, chosen);
    if (draft) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setBefore(draft);
  };
  const undo = async () => {
    if (!before) return;
    Haptics.selectionAsync();
    setBefore(null);
    await undoWorkoutChanges(db, workout.id, before);
  };

  const [picked, setPicked] = useState<number | null>(null);
  const first = placeOf(
    kept?.review.changes[0]?.exercise ?? kept?.review.sentences.find((s) => s.exercise !== null)?.exercise,
  );
  const on = Math.min(picked ?? Math.max(0, first), count - 1);

  const figure = Math.min(320, Math.round(height * 0.347));

  const settled = kept !== null && !writing;
  const past = request.before.length;
  const doing =
    reading === null || reading <= count
      ? `Reading your ${request.sets} ${request.sets === 1 ? 'set' : 'sets'}`
      : past > 0
        ? `Comparing with your last ${past === 1 ? '' : `${past} `}${name}`
        : 'Writing your review';

  let button: 'save' | 'done' | 'signIn' | 'start' | null = null;
  if (settled) button = saved.length === 0 && chosen.length > 0 ? 'save' : 'done';
  else if (kept === null && reading === null) button = signedIn ? 'start' : 'signIn';
  const title = {
    save: `Save ${chosen.length} ${chosen.length === 1 ? 'Change' : 'Changes'}`,
    done: 'Done',
    signIn: 'Sign In to Review',
    start: failed ? 'Try Again' : 'AI Review',
  };
  const press = () => {
    if (button === 'save') save();
    else if (button === 'done') router.back();
    else if (button === 'signIn') router.push('/settings');
    else start();
  };
  const note =
    kept === null && reading !== null
      ? doing
      : failed && kept === null
        ? failed === 'silent'
          ? 'Couldn’t reach Claude'
          : 'Claude didn’t finish. Nothing was used.'
        : null;

  // While it's written the foot is empty, but there: what's under it doesn't jump as the button comes.
  const foot = writing ? (
    <View />
  ) : (
    <>
      {note && (
        <Animated.Text
          key={note}
          entering={fadeIn(200)}
          accessibilityLiveRegion="polite"
          style={[words.text, styles.note, !button && styles.alone, { color: paper.dim }]}>
          {note}
        </Animated.Text>
      )}
      {settled && saved.length > 0 && before && (
        <Animated.View entering={fadeIn(200)} style={styles.changed}>
          <Text
            accessibilityLiveRegion="polite"
            numberOfLines={1}
            style={[words.text, styles.what, { color: paper.dim }]}>
            {name} changed
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={undo}
            style={({ pressed }) => [styles.undo, pressed && styles.pressed]}>
            <Text style={[words.text, words.strong, { color: paper.ink }]}>Undo</Text>
          </Pressable>
        </Animated.View>
      )}
      {button && (
        <Animated.View entering={fadeIn(260)}>
          <GoButton kind={title[button]} title={title[button]} onPress={press} />
        </Animated.View>
      )}
    </>
  );

  return (
    <Page over={false} leave="close" titled title={name} actions={settled && <Options kept={kept} />} foot={foot}>
      <StatusBar style="auto" />
      <PageScroll scrollEnabled={settled} showsVerticalScrollIndicator={false}>
        <Figure shown={shown} sides={sides} width={width} height={figure} />
        <View style={styles.under}>
          {kept === null ? (
            <Animated.View key="lines" exiting={fadeOut(180)} style={styles.inset}>
              <Listed
                figure={figure}
                exercises={request.exercises}
                shown={reading === null ? count : Math.min(reading, count)}
                on={reading === null || reading > count ? null : reading - 1}
              />
            </Animated.View>
          ) : (
            <Animated.View key="brief" entering={fadeIn(writing ? 1 : 200)}>
              <Written figure={figure} writing={writing} onSkip={() => setComing('whole')}>
                <Brief
                  key={coming === 'whole' ? 'whole' : 'rising'}
                  sentences={kept.review.sentences}
                  rise={coming !== 'whole'}
                />
              </Written>
              {settled && (
                <Animated.View entering={fadeIn(260)}>
                  {changes.length > 0 && (
                    <Section wide title={`Next ${name}`}>
                      <View style={styles.changes}>
                        {changes.map((change, i) => {
                          if (saved.length > 0 && !saved.includes(i)) return null;
                          const {
                            title: what,
                            from,
                            to,
                          } = changeWords(
                            change.kind,
                            withoutEquipment(kept.exercises[change.exercise].name),
                            kept.from[i],
                            change.to,
                          );
                          const detail = (
                            <>
                              {from} → <Text style={[words.strong, { color: paper.ink }]}>{to}</Text>
                            </>
                          );
                          return saved.length > 0 ? (
                            <SavedRow key={i} title={what} detail={detail} said={`${from} to ${to}`} />
                          ) : (
                            <FormSwitch
                              key={i}
                              label={what}
                              detail={detail}
                              said={`${from} to ${to}`}
                              value={!off.includes(i)}
                              onChange={(yes) => setOff(yes ? off.filter((o) => o !== i) : [...off, i])}
                            />
                          );
                        })}
                      </View>
                    </Section>
                  )}
                  <View style={styles.detail}>
                    <Detail
                      facts={facts}
                      startedAt={workout.started_at}
                      endedAt={workout.ended_at ?? workout.started_at}
                      heart={heart}
                      on={on}
                      onChoose={setPicked}
                      width={width - 2 * EDGE}
                    />
                  </View>
                  <Text style={[words.text, styles.claude, { color: paper.dim }]}>
                    Written by Claude. It can be wrong.
                  </Text>
                </Animated.View>
              )}
            </Animated.View>
          )}
        </View>
      </PageScroll>
      {confirmSheet}
      {consentSheet}
    </Page>
  );
}

/** The workout as it's read, in what the body and the foot leave of the page. */
function Listed({ figure, ...lines }: Omit<ComponentProps<typeof Lines>, 'height'> & { figure: number }) {
  const { heading, end, tall } = usePage();
  return <Lines {...lines} height={tall - heading - figure + LAP - end} />;
}

/** The review itself. A tap anywhere on it while it's being written shows it all. */
function Written({
  figure,
  writing,
  onSkip,
  children,
}: {
  figure: number;
  writing: boolean;
  onSkip: () => void;
  children: ReactNode;
}) {
  const { heading, tall } = usePage();
  return (
    <Pressable
      disabled={!writing}
      accessible={false}
      onPress={onSkip}
      style={[styles.inset, writing && { minHeight: tall - heading - figure + LAP }]}>
      {children}
    </Pressable>
  );
}

/** What Claude may read, and reporting what it wrote. */
function Options({ kept }: { kept: KeptReview }) {
  const { sent, actions, sheet } = useAiReport('workout', kept.review);
  return (
    <>
      <More
        label="More"
        actions={[
          {
            title: 'AI Settings',
            icon: { ios: 'gearshape', android: 'settings' },
            onPress: () => router.push('/ai-settings'),
          },
          sent
            ? { title: 'Reported', icon: { ios: 'checkmark', android: 'check' } }
            : { title: 'Report This Review', icon: { ios: 'flag', android: 'flag' }, actions },
        ]}
      />
      {sheet}
    </>
  );
}

/** A change that's been made. */
function SavedRow({ title, detail, said }: { title: string; detail: ReactNode; said: string }) {
  const paper = usePaper();
  const c = useColors();
  return (
    <View accessible accessibilityLabel={`${title}, ${said}, saved`} style={styles.savedRow}>
      <View style={styles.savedText}>
        <Text style={[words.text, { color: paper.ink }]}>{title}</Text>
        <Text style={[words.text, { color: paper.dim }]}>{detail}</Text>
      </View>
      <Icon ios="checkmark" android="check" size={20} weight="semibold" color={c.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  under: { marginTop: -LAP },
  inset: { paddingHorizontal: EDGE },
  changes: { marginTop: -8 },
  detail: { marginTop: 64, paddingHorizontal: EDGE },
  claude: { marginTop: 32, paddingHorizontal: EDGE },
  note: { textAlign: 'center', marginBottom: 16 },
  /** Where the button would be. */
  alone: { height: GO, lineHeight: GO, marginBottom: 0 },
  changed: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: -8, marginBottom: 6 },
  what: { flexShrink: 1 },
  undo: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  // As high as the switch's row it was.
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
  savedText: { flex: 1 },
});
