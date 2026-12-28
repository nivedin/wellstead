import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAiConsent } from '@/components/ai-consent';
import { AiReport } from '@/components/ai-report';
import { Stopped, Working } from '@/components/ai-work';
import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { BestRow } from '@/components/page/best-row';
import { Page as Shell, PageHeading, PageScroll, usePage } from '@/components/page/page';
import { Quiet as Aside } from '@/components/page/parts';
import { EDGE, HEADING_SCALE, Meter, Section, words } from '@/components/tabs/parts';
import { Worked } from '@/components/tabs/turntable';
import { useColors } from '@/constants/theme';
import { getLastBests, getWeekRecap, type LastBest, type WeekRecap } from '@/db/recap';
import { getMuscleLog } from '@/db/recommend';
import {
  applyReview,
  computeWeekReview,
  finishReview,
  getStoredReview,
  reviewedWeek,
  storeReview,
  type StoredReview,
} from '@/db/review';
import { getPlannedNames } from '@/db/schedule';
import type { Settings } from '@/db/settings';
import { getAccount } from '@/db/sync';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import { aiBlocked, aiFailed, aiFailure, aiOff, requestReview, type AiFailure } from '@/lib/ai';
import { setRange, type ReviewChange, type ReviewRequest } from '@/lib/ai-protocol';
import { weekSentences } from '@/lib/ai-sentences';
import { addDays, daysAgo, startOfDay, weekdayName } from '@/lib/days';
import { inBrackets, muscleLabel, withoutEquipment } from '@/lib/labels';
import { fadeIn } from '@/lib/motion';
import { workedMuscles } from '@/lib/muscle-progress';
import { noneLeft, offerPlus } from '@/lib/plus';
import type { ExerciseWork } from '@/lib/recommend';
import { parseReminderTime } from '@/lib/reminder-times';
import { setChange } from '@/lib/set-change';
import { formatSetWithUnit } from '@/lib/set-format';
import { weekDone } from '@/lib/streak';
import { past, standOf } from '@/lib/tabs/stand';
import { formatHoursMinutes } from '@/lib/units';
import { useBack } from '@/lib/use-back';
import { useSlip } from '@/lib/use-slip';

const sets = (n: number) => `${n} ${n === 1 ? 'Set' : 'Sets'}`;

/** A change as a title and the value beside it. */
function describe(change: ReviewChange, request: ReviewRequest): { title: string; value: string } {
  if (change.kind === 'move_day') {
    const template = request.schedule.find((d) => d.weekday === change.from)?.template;
    return {
      title: template === undefined ? weekdayName(change.from) : request.templates[template].name,
      value: `${weekdayName(change.from)} → ${weekdayName(change.to)}`,
    };
  }
  const exercise = request.exercises[change.exercise].name;
  const template = request.templates[change.template].name;
  if (change.kind === 'add_exercise') {
    return { title: `${template} · ${exercise}`, value: `+ ${change.sets} × ${change.reps}` };
  }
  if (change.kind === 'swap') {
    return { title: `${template} · ${exercise}`, value: `→ ${request.exercises[change.to].name}` };
  }
  return {
    title: `${template} · ${exercise}`,
    value: `${change.kind === 'add_sets' ? '+' : '−'}${sets(change.sets)}`,
  };
}

/** What a button says to make the change. */
function actionOf(change: ReviewChange, request: ReviewRequest): string {
  if (change.kind === 'move_day') return `Move to ${weekdayName(change.to, 'long')}`;
  if (change.kind === 'swap') return 'Swap';
  if (change.kind === 'add_exercise') return `Add to ${request.templates[change.template].name}`;
  return change.kind === 'add_sets' ? `Add ${sets(change.sets)}` : `Remove ${sets(change.sets)}`;
}

/** What a change trains, for the body: the exercise it's about, or the workout it moves. */
function workOf(change: ReviewChange, request: ReviewRequest): ExerciseWork[] {
  const work = (exercise: number, sets = 1) => {
    const { name, muscle } = request.exercises[exercise];
    return { name, muscle, sets };
  };
  if (change.kind === 'swap') return [work(change.to)];
  if (change.kind !== 'move_day') return [work(change.exercise)];
  const template = request.schedule.find((d) => d.weekday === change.from)?.template;
  if (template === undefined) return [];
  return request.templates[template].exercises.map((e) => work(e.exercise, e.sets));
}

export default function ReviewScreen() {
  const settings = useSettings();
  return settings ? <Review settings={settings} /> : <Blank />;
}

const Blank = () => <Shell over={false} leave="close" title="" />;

type Page = 'week' | 'bests' | 'next';

/**
 * The week in three pages: how it went, its new bests, and the next. The first two are worked out
 * here; changes to the plan come from Claude, once asked for, one at a time.
 */
function Review({ settings }: { settings: Settings }) {
  const db = useSQLiteContext();
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  const [weekStart] = useState(() => reviewedWeek(Date.now(), parseReminderTime(settings.review_reminder)));
  const stored = useQuery(
    async (db): Promise<StoredReview> =>
      (await getStoredReview(db, weekStart)) ?? {
        week: await computeWeekReview(db, weekStart),
        review: null,
        done: false,
      },
    [weekStart],
    { tables: ['weekly_review'] },
  );
  const facts = useQuery(
    async (db) => ({
      recap: await getWeekRecap(db, weekStart, Date.now()),
      work: (await getMuscleLog(db, weekStart)).filter((entry) => entry.at < addDays(weekStart, 7)),
      planned: await getPlannedNames(db),
    }),
    [weekStart],
    { live: false },
  );
  const stalledIds = stored?.week.request.stalls.map((s) => stored.week.exerciseIds[s.exercise]);
  const stalled = useQuery(
    (db) => (stalledIds ? getLastBests(db, stalledIds, addDays(weekStart, 7)) : Promise.resolve(null)),
    [stalledIds, weekStart],
    { live: false },
  );
  const [today] = useState(() => startOfDay(Date.now()));
  const [confirm, confirmSheet] = useConfirm();
  const [allow, consentSheet] = useAiConsent();
  const [page, setPage] = useState<Page>('week');
  const [asking, setAsking] = useState(false);
  /** Why asking failed: the server said so, and nothing was used, or it didn't answer. */
  const [failed, setFailed] = useState<AiFailure | null>(null);
  /** What was said to each change so far. */
  const [answers, setAnswers] = useState<boolean[]>([]);
  /** The changes are made once: a tap as the page leaves would make them all again. */
  const finished = useRef(false);

  const pages: Page[] = facts && facts.recap.records.length === 0 ? ['week', 'next'] : ['week', 'bests', 'next'];
  const at = pages.indexOf(page);

  // Android back goes to the page before, and from the first, out. Out while it's asking too: the answer's kept.
  const before = at > 0 ? pages[at - 1] : null;
  useBack(() => {
    if (failed) setFailed(null);
    else if (before && !asking) setPage(before);
    else router.back();
  });

  // What each page is about, on the body: it stays, and turns to the next.
  const change = page === 'next' ? stored?.review?.changes[answers.length] : undefined;
  const work = useMemo((): ExerciseWork[] => {
    if (!facts || !stored) return [];
    if (page === 'week') return facts.work;
    if (page === 'bests') {
      const names = new Set(facts.recap.records.map((record) => record.name));
      return facts.work.filter((entry) => names.has(entry.name));
    }
    return change ? workOf(change, stored.week.request) : planOf(stored.week.request);
  }, [facts, stored, page, change]);

  if (signedIn === undefined || !stored || !facts || !stalled) return <Blank />;
  const { week, review } = stored;
  const { request } = week;

  const range = `${new Date(weekStart).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${new Date(
    addDays(weekStart, 6),
  ).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  // Reviewed on Sunday, the plan is for the week to come; after that, for the one under way.
  const ahead = today < addDays(weekStart, 7) ? 'Next Week' : 'This Week';
  const say = (title: string, message?: string) =>
    confirm({ title, message, action: 'OK', destructive: false, cancel: false });

  const ask = async () => {
    if (await allow('Weekly Review')) await send();
  };
  const send = async (): Promise<void> => {
    setFailed(null);
    setAsking(true);
    try {
      const answer = await requestReview(request);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await storeReview(db, weekStart, week, answer);
    } catch (error) {
      setAsking(false);
      if (noneLeft(error)) {
        if (await offerPlus(error, { from: 'review' }, say, 'You’ve used your free review.')) await send();
      } else if (aiBlocked(error)) {
        await confirm({ title: aiOff, action: 'OK', destructive: false, cancel: false });
      } else {
        setFailed(await aiFailure(db, error));
      }
    } finally {
      setAsking(false);
    }
  };

  const finish = async (chosen: ReviewChange[]) => {
    if (finished.current) return;
    finished.current = true;
    if (chosen.length > 0) {
      await applyReview(db, weekStart, week, chosen);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      await finishReview(db, weekStart, week);
    }
    router.back();
  };
  const goOn = () => {
    Haptics.selectionAsync();
    setPage(pages[at + 1]);
  };
  const answer = (yes: boolean) => {
    const all = [...answers, yes];
    if (all.length < review!.changes.length) {
      Haptics.selectionAsync();
      setAnswers(all);
    } else finish(review!.changes.filter((_, i) => all[i]));
  };

  const along = <Along at={at} of={pages.length} />;
  if (asking) {
    return (
      <Shell over={false} leave="close" title="" along={along}>
        <Working label={`Reviewing ${range}`} lines={weekSentences(week)} />
        {confirmSheet}
        {consentSheet}
      </Shell>
    );
  }
  if (failed) {
    return (
      <Shell over={false} leave="close" title="" along={along} foot={<GoButton kind="again" title="Try Again" onPress={ask} />}>
        <Stopped parts={[{ text: 'Couldn’t review your week. ', strong: true }, { text: aiFailed[failed] }]} />
        {confirmSheet}
        {consentSheet}
      </Shell>
    );
  }

  let title = ahead;
  let told: ReactNode;
  let under: ReactNode;
  let foot: ReactNode;
  if (page === 'week') {
    title = 'Your Week';
    told = <WeekFigures recap={facts.recap} />;
    under = <WeekLists week={week} stalled={stalled} settings={settings} today={today} />;
    foot = <GoButton kind="next" title="Next" onPress={goOn} />;
  } else if (page === 'bests') {
    const { length } = facts.recap.records;
    title = 'New Bests';
    told = <Figure value={String(length)} unit={length === 1 ? 'lift' : 'lifts'} />;
    under = <Bests recap={facts.recap} settings={settings} />;
    foot = <GoButton kind="next" title="Next" onPress={goOn} />;
  } else if (change) {
    told = <Change change={change} request={request} />;
    under = (
      <AiReport
        kind="review"
        title="Report These Changes"
        answer={review!.changes.map((each) => ({ ...describe(each, request), reason: each.reason }))}
        style={styles.report}
      />
    );
    foot = (
      <>
        <Quiet title="Keep as It Is" onPress={() => answer(false)} />
        <GoButton kind={`change ${answers.length}`} title={actionOf(change, request)} onPress={() => answer(true)} />
      </>
    );
  } else {
    const { size } = facts.planned;
    // Asked, and there's nothing to change: the week stays as it's planned.
    if (review?.changes.length === 0) title = 'No Changes';
    told = size > 0 && <Figure value={String(size)} unit={size === 1 ? 'workout' : 'workouts'} />;
    under = <Days planned={facts.planned} missed={request.missed} />;
    foot =
      review || !week.flagged ? (
        <GoButton kind="done" title="Done" onPress={() => finish([])} />
      ) : (
        <>
          <Quiet title="Done" onPress={() => finish([])} />
          {signedIn ? (
            <GoButton kind="ask" title="Suggest Changes" onPress={ask} />
          ) : (
            <GoButton kind="sign in" title="Sign In to Review" onPress={() => router.push('/settings')} />
          )}
        </>
      );
  }

  return (
    <Shell over={false} leave="close" title={title} along={along} foot={foot}>
      <StatusBar style="auto" />
      <Told on={`${page} ${answers.length}`} work={work} title={title} dates={page === 'week' ? range : undefined} told={told} under={under} />
      {confirmSheet}
      {consentSheet}
    </Shell>
  );
}

/** How far through the pages it is. */
function Along({ at, of }: { at: number; of: number }) {
  const paper = usePaper();
  return (
    <View accessible accessibilityLabel={`Page ${at + 1} of ${of}`} style={styles.along}>
      {Array.from({ length: of }, (_, i) => (
        <Animated.View
          key={i}
          style={[
            styles.part,
            { backgroundColor: i <= at ? paper.ink : paper.off, transitionProperty: 'backgroundColor', transitionDuration: 220 },
          ]}
        />
      ))}
    </View>
  );
}

/** What can be done instead of what the main button does, over that. */
function Quiet({ title, onPress }: { title: string; onPress: () => void }) {
  const paper = usePaper();
  // The next change comes in under the finger: a second tap would answer that one too.
  const press = useSlip(onPress);
  return (
    <Animated.View entering={fadeIn(200)} style={styles.quiet}>
      <Pressable accessibilityRole="button" onPress={press} style={({ pressed }) => [styles.word, pressed && styles.pressed]}>
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, words.strong, { color: paper.ink }]}>
          {title}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

type ToldProps = {
  /** Which page it is: another one's words come in over the same body. */
  on: string;
  work: ExerciseWork[];
  title: string;
  dates?: string;
  /** Beside the body, and under it. */
  told: ReactNode;
  under: ReactNode;
};

/** The body's stage on the page, from the page's heading down; the body on it is larger than the past workout's, and goes off the side. */
const HERO = 542;
const BODY = { width: 480, height: 530 };
const SHOWN = 294;

/** A page of the week: what it says beside the body that did it. */
function Told({ on, work, title, dates, told, under }: ToldProps) {
  const paper = usePaper();
  const { heading } = usePage();
  const { width } = useWindowDimensions();
  const stand = useMemo(() => standOf(work, past), [work]);
  const facing = useMemo(() => ({ radians: stand.facing }), [stand]);
  const trained = workedMuscles(work).map(({ muscle }) => muscleLabel[muscle]);

  const scroller = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const was = useRef(on);
  const pool = paper.dark ? '#1D1618' : '#FFFFFF';
  return (
    <PageScroll
      ref={scroller}
      showsVerticalScrollIndicator={false}
      // Another page starts at its top.
      onContentSizeChange={() => {
        if (was.current === on) return;
        was.current = on;
        scroller.current?.scrollTo({ y: 0, animated: false });
      }}>
      <View style={styles.hero}>
        <View
          pointerEvents="none"
          style={[styles.pool, { top: -heading, experimental_backgroundImage: `radial-gradient(62% 38% at 62% 48%, ${pool}, ${pool}00)` }]}
        />
        <Worked
          as="past"
          glow={stand.glow}
          facing={facing}
          framing={stand.framing}
          arrives
          label={trained.length > 0 ? `Trained: ${trained.join(', ')}` : 'Body'}
          style={[styles.body, { left: width - SHOWN }]}
        />
        <Animated.View key={on} pointerEvents="none" entering={fadeIn(240)} style={styles.beside}>
          <PageHeading title={title}>{dates && <Text style={[words.text, { color: paper.dim }]}>{dates}</Text>}</PageHeading>
          <View style={[styles.told, !dates && styles.higher]}>{told}</View>
        </Animated.View>
      </View>
      <Animated.View key={on} entering={fadeIn(240)}>
        {under}
      </Animated.View>
    </PageScroll>
  );
}

type Against = { text: string; better: boolean };

/** A figure of the week, what it's of, and what it is against the week before. */
function Figure({ value, unit, line }: { value: string; unit: string; line?: Against }) {
  const c = useColors();
  const paper = usePaper();
  return (
    <View accessible>
      <Text allowFontScaling={false} style={[styles.figure, { color: paper.ink }]}>
        {value}
      </Text>
      <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.ink }]}>
        {unit}
      </Text>
      {line && (
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, line.better && words.strong, { color: line.better ? c.accent : paper.dim }]}>
          {line.text}
        </Text>
      )}
    </View>
  );
}

/** "3:28" for hours and minutes, or "45" under an hour. */
function hours(seconds: number): { value: string; unit: string } {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return { value: String(minutes), unit: 'min' };
  return { value: `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`, unit: 'hours' };
}

/** "+12min" against the week before; nothing without one, or for no change. */
function against(now: number, before: number | undefined, shown: (difference: number) => string): Against | undefined {
  if (before === undefined || now === before) return undefined;
  return { text: `${now > before ? '+' : '−'}${shown(Math.abs(now - before))}`, better: now > before };
}

function WeekFigures({ recap }: { recap: WeekRecap }) {
  const trained = weekDone(recap.workouts, recap.target);
  const minutes = (seconds: number) => Math.round(seconds / 60);
  return (
    <>
      <Figure
        value={trained.count}
        unit={trained.unit}
        line={recap.streak > 1 ? { text: `${recap.streak} weeks`, better: true } : undefined}
      />
      <Figure
        {...hours(recap.seconds)}
        line={against(minutes(recap.seconds), recap.before ? minutes(recap.before.seconds) : undefined, (m) => formatHoursMinutes(m * 60))}
      />
      <Figure
        value={String(recap.bests)}
        unit={recap.bests === 1 ? 'new best' : 'new bests'}
        line={against(recap.bests, recap.before?.bests, String)}
      />
    </>
  );
}

type ListsProps = { week: StoredReview['week']; stalled: LastBest[]; settings: Settings; today: number };

/** What each muscle got against what's ideal, and the lifts that have stood still. */
function WeekLists({ week, stalled, settings, today }: ListsProps) {
  const paper = usePaper();
  const { request } = week;
  const [low, high] = setRange[request.goal];
  const muscles = [...request.muscles].sort((a, b) => b.done - a.done);
  const scale = Math.max(high * 1.5, ...muscles.map((m) => m.done));
  return (
    <>
      <Section wide title="Sets per Muscle" detail={`${low}–${high} is ideal`} style={styles.first}>
        {muscles.map((m) => (
          <View
            key={m.muscle}
            accessible
            accessibilityLabel={`${muscleLabel[m.muscle]}, ${m.done} ${m.done === 1 ? 'set' : 'sets'}, ${low} to ${high} is ideal`}
            style={styles.muscle}>
            <View style={styles.pair}>
              <Text style={[words.text, { color: paper.ink }]}>{muscleLabel[m.muscle]}</Text>
              <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.count, { color: paper.ink }]}>
                {m.done}
              </Text>
            </View>
            <View style={styles.track}>
              <View
                style={[
                  styles.ideal,
                  { backgroundColor: paper.off, left: `${(low / scale) * 100}%`, width: `${((high - low) / scale) * 100}%` },
                ]}
              />
              <Meter share={m.done / scale} style={styles.meter} />
            </View>
          </View>
        ))}
      </Section>

      {stalled.length > 0 && (
        <Section wide title="Stalled" detail="Last Best">
          <View style={styles.rows}>
            {stalled.map((lift) => (
              <BestRow
                key={lift.exercise_id}
                name={withoutEquipment(request.exercises[week.exerciseIds.indexOf(lift.exercise_id)].name)}
                figure={formatSetWithUnit(lift.set, lift.kind, lift.unit ?? settings.unit)}>
                {daysAgo(lift.at, today)}
              </BestRow>
            ))}
          </View>
        </Section>
      )}
    </>
  );
}

function Bests({ recap, settings }: { recap: WeekRecap; settings: Settings }) {
  const c = useColors();
  return (
    <View style={styles.list}>
      {recap.records.map((record) => {
        const unit = record.unit ?? settings.unit;
        return (
          <BestRow key={record.exercise_id} name={withoutEquipment(record.name)} figure={formatSetWithUnit(record.set, record.kind, unit)}>
            <Text style={[words.strong, { color: c.accent }]}>{setChange(record.set, record.before, record.kind, unit).text}</Text>
          </BestRow>
        );
      })}
    </View>
  );
}

/** Everything the plan has in a week. */
const planOf = ({ schedule, templates, exercises }: ReviewRequest): ExerciseWork[] =>
  schedule.flatMap(({ template }) =>
    templates[template].exercises.map(({ exercise, sets }) => {
      const { name, muscle } = exercises[exercise];
      return { name, muscle, sets };
    }),
  );

/** The days planned, and any whose workout has been missed two weeks running. */
function Days({ planned, missed }: { planned: Map<number, string>; missed: number[] }) {
  const paper = usePaper();
  // Monday first.
  const days = [...planned].sort(([a], [b]) => ((a + 6) % 7) - ((b + 6) % 7));
  return (
    <View style={styles.list}>
      {days.map(([weekday, name]) => (
        <View key={weekday} accessible style={styles.day}>
          <View style={styles.grows}>
            <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.named, { color: paper.ink }]}>
              {name}
            </Text>
            {missed.includes(weekday) && <Text style={[words.small, { color: paper.dim }]}>Missed</Text>}
          </View>
          <Text style={[words.text, { color: paper.dim }]}>{weekdayName(weekday, 'long')}</Text>
        </View>
      ))}
    </View>
  );
}

/** One change Claude would make, and why. */
function Change({ change, request }: { change: ReviewChange; request: ReviewRequest }) {
  const c = useColors();
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const { title, value } = describe(change, request);
  const moves = change.kind === 'move_day';
  return (
    <>
      <View accessible accessibilityLabel={`${title}, ${value}`} style={{ width: width * 0.54 }}>
        {!moves && <Text style={[words.text, words.strong, { color: c.accent }]}>{request.templates[change.template].name}</Text>}
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.about, { color: paper.ink }]}>
          {moves ? title : <Lift name={request.exercises[change.exercise].name} />}
        </Text>
        {change.kind === 'swap' ? (
          <>
            <View style={styles.into}>
              <Icon ios="arrow.down" android="arrow_downward" size={20} weight="semibold" color={c.accent} />
            </View>
            <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.about, { color: paper.ink }]}>
              <Lift name={request.exercises[change.to].name} />
            </Text>
          </>
        ) : (
          <Text allowFontScaling={false} style={[styles.value, { color: paper.ink }]}>
            {value}
          </Text>
        )}
      </View>
      <Text style={[words.text, styles.reason, { color: paper.ink }]}>{change.reason}</Text>
    </>
  );
}

/** An exercise by its name, and what it's done with more quietly after that. */
function Lift({ name }: { name: string }) {
  const how = inBrackets(name);
  return (
    <>
      {withoutEquipment(name)}
      {how && <Aside>{`  ${how}`}</Aside>}
    </>
  );
}

const styles = StyleSheet.create({
  along: { flexDirection: 'row', gap: 6 },
  part: { flex: 1, height: 3, borderRadius: 1.5 },
  quiet: { alignItems: 'center', marginTop: -12, marginBottom: 6 },
  word: { minHeight: 44, paddingHorizontal: 20, justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  hero: { minHeight: HERO },
  pool: { position: 'absolute', left: 0, right: 0, height: 852 },
  body: { position: 'absolute', top: 22, width: BODY.width, height: BODY.height },
  beside: { flexGrow: 1 },
  told: { flexGrow: 1, marginTop: 34, paddingHorizontal: EDGE, gap: 26 },
  // Where the figures would start under a page's dates.
  higher: { marginTop: 34 + 24 },
  figure: { marginLeft: -2, fontSize: 64, lineHeight: 72, marginVertical: -5, fontWeight: '700', letterSpacing: -2.9, fontVariant: ['tabular-nums'] },
  about: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.6 },
  into: { alignSelf: 'flex-start', marginVertical: 8 },
  value: { marginTop: 10, fontSize: 40, lineHeight: 46, fontWeight: '700', letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  // Over the body where that's gone into the page, so it's seen with what it's about.
  reason: { marginTop: 'auto', marginBottom: 14 },
  report: { marginLeft: EDGE },
  first: { marginTop: 12 },
  muscle: { gap: 7, paddingBottom: 18 },
  pair: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  count: { fontSize: 22, lineHeight: 26, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  track: { height: 10, justifyContent: 'center' },
  ideal: { position: 'absolute', top: 0, bottom: 0, borderRadius: 5 },
  meter: { height: 4, borderRadius: 2, backgroundColor: 'transparent' },
  rows: { marginTop: -7 },
  list: { marginTop: 12, paddingHorizontal: EDGE },
  day: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  grows: { flex: 1 },
  named: { fontSize: 19, lineHeight: 25, fontWeight: '700', letterSpacing: -0.45 },
});
