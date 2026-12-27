import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAiConsent, type Allowed } from '@/components/ai-consent';
import { useAiReport } from '@/components/ai-report';
import { BARE_HEAD, BareHead, HeadIcon } from '@/components/bare-head';
import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { GO, GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { SwitchRow } from '@/components/switch-row';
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
  const paper = usePaper();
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

  return (
    <View style={[styles.screen, { backgroundColor: paper.page }]}>
      <StatusBar style="auto" />
      {data && settings && kept !== undefined && signedIn !== undefined && (
        <Review {...data} kept={kept} settings={settings} signedIn={signedIn} allowed={allowed} />
      )}
    </View>
  );
}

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
  const c = useColors();
  const insets = useSafeAreaInsets();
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
      const samples = may.heart && (!fromHealth || settings.health_connected) ? await readWorkoutHeart(db, workout) : null;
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
  const words = useMemo(() => (kept ? briefWords(kept.review.sentences) : []), [kept]);
  const [sentence, setSentence] = useState(0);
  const writing = coming === 'rising' && kept !== null;
  const length = words.length;
  useEffect(() => {
    if (!writing) return;
    const timers = words.flatMap((w, i) =>
      i > 0 && w.sentence !== words[i - 1].sentence ? [setTimeout(() => setSentence(w.sentence), i * WORD_MS)] : [],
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
  const first = placeOf(kept?.review.changes[0]?.exercise ?? kept?.review.sentences.find((s) => s.exercise !== null)?.exercise);
  const on = Math.min(picked ?? Math.max(0, first), count - 1);

  const top = insets.top + BARE_HEAD;
  const figure = Math.min(320, Math.round(height * 0.347));
  const listTop = top + figure - 14;
  const foot = GO + Math.max(insets.bottom + 6, 24);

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

  return (
    <>
      <ScrollView
        scrollEnabled={settled}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: top, paddingBottom: foot + (before ? 72 : 32) }}>
        <Figure shown={shown} sides={sides} width={width} height={figure} />
        <View style={{ marginTop: -14 }}>
          {kept === null ? (
            <Animated.View key="lines" exiting={fadeOut(180)} style={styles.inset}>
              <Lines
                exercises={request.exercises}
                shown={reading === null ? count : Math.min(reading, count)}
                on={reading === null || reading > count ? null : reading - 1}
                height={height - listTop - foot - 48}
              />
            </Animated.View>
          ) : (
            <Animated.View key="brief" entering={fadeIn(writing ? 1 : 200)}>
              <Pressable
                disabled={!writing}
                accessible={false}
                onPress={() => setComing('whole')}
                style={[styles.inset, writing && { minHeight: height - listTop }]}>
                <Brief key={coming === 'whole' ? 'whole' : 'rising'} sentences={kept.review.sentences} rise={coming !== 'whole'} />
              </Pressable>
              {settled && (
                <Animated.View entering={fadeIn(260)} style={styles.inset}>
                  {changes.length > 0 && (
                    <View style={styles.section}>
                      <Text accessibilityRole="header" style={[styles.heading, { color: paper.ink }]}>
                        Next {name}
                      </Text>
                      {changes.map((change, i) => {
                        if (saved.length > 0 && !saved.includes(i)) return null;
                        const said = changeWords(
                          change.kind,
                          withoutEquipment(kept.exercises[change.exercise].name),
                          kept.from[i],
                          change.to,
                        );
                        const detail = (
                          <>
                            {said.from} → <Text style={[styles.to, { color: paper.ink }]}>{said.to}</Text>
                          </>
                        );
                        return saved.length > 0 ? (
                          <SavedRow key={i} title={said.title} detail={detail} said={`${said.from} to ${said.to}`} />
                        ) : (
                          <SwitchRow
                            key={i}
                            title={said.title}
                            detail={detail}
                            said={`${said.from} to ${said.to}`}
                            value={!off.includes(i)}
                            onChange={(yes) => setOff(yes ? off.filter((o) => o !== i) : [...off, i])}
                          />
                        );
                      })}
                    </View>
                  )}
                  <View style={styles.section}>
                    <Detail
                      facts={facts}
                      startedAt={workout.started_at}
                      endedAt={workout.ended_at ?? workout.started_at}
                      heart={heart}
                      on={on}
                      onChoose={setPicked}
                      width={width - 2 * INSET}
                    />
                  </View>
                  <Text style={[styles.claude, { color: paper.dim }]}>Written by Claude. It can be wrong.</Text>
                </Animated.View>
              )}
            </Animated.View>
          )}
        </View>
      </ScrollView>

      {(button || note) && (
        <View
          pointerEvents="box-none"
          style={[
            styles.foot,
            {
              paddingBottom: foot - GO,
              paddingTop: 40,
              experimental_backgroundImage: `linear-gradient(${paper.page}00, ${paper.page} ${before ? 40 : 60}%)`,
            },
          ]}>
          {note && (
            <Animated.Text
              key={note}
              entering={fadeIn(200)}
              accessibilityLiveRegion="polite"
              style={[styles.note, !button && styles.alone, { color: paper.dim }]}>
              {note}
            </Animated.Text>
          )}
          {settled && saved.length > 0 && before && (
            <Animated.View entering={fadeIn(200)} style={styles.changed}>
              <Text accessibilityLiveRegion="polite" style={[styles.said, { color: paper.dim }]}>
                {name} changed
              </Text>
              <Pressable accessibilityRole="button" onPress={undo} hitSlop={12} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <Text style={[styles.said, styles.to, { color: c.accent }]}>Undo</Text>
              </Pressable>
            </Animated.View>
          )}
          {button && (
            <Animated.View entering={fadeIn(260)}>
              <GoButton kind={title[button]} title={title[button]} onPress={press} />
            </Animated.View>
          )}
        </View>
      )}

      <BareHead title={name} onClose={() => router.back()} right={settled ? <More kept={kept} /> : undefined} />
      {confirmSheet}
      {consentSheet}
    </>
  );
}

/** What Claude may read, and reporting what it wrote. */
function More({ kept }: { kept: KeptReview }) {
  const { sent, actions, sheet } = useAiReport('workout', kept.review);
  return (
    <>
      <Menu
        label="More"
        actions={[
          { title: 'AI Settings', icon: { ios: 'gearshape', android: 'settings' }, onPress: () => router.push('/ai-settings') },
          sent
            ? { title: 'Reported', icon: { ios: 'checkmark', android: 'check' } }
            : { title: 'Report This Review', icon: { ios: 'flag', android: 'flag' }, actions },
        ]}>
        <HeadIcon icon={{ ios: 'ellipsis', android: 'more_horiz' }} />
      </Menu>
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
        <Text style={[styles.savedTitle, { color: paper.ink }]}>{title}</Text>
        <Text style={[styles.said, { color: paper.dim }]}>{detail}</Text>
      </View>
      <Icon ios="checkmark" android="check" size={20} weight="semibold" color={c.accent} />
    </View>
  );
}

const INSET = 24;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  inset: { paddingHorizontal: INSET },
  section: { marginTop: 36 },
  heading: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3, marginBottom: 4 },
  to: { fontWeight: '600' },
  claude: { marginTop: 28, fontSize: 17, lineHeight: 22 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20 },
  note: { textAlign: 'center', fontSize: 17, lineHeight: 22, marginBottom: 16 },
  /** Where the button would be. */
  alone: { height: GO, lineHeight: GO, marginBottom: 0 },
  changed: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 14 },
  said: { fontSize: 17, lineHeight: 22, fontVariant: ['tabular-nums'] },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 64, paddingVertical: 8 },
  savedText: { flex: 1 },
  savedTitle: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
});
