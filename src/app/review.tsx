import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AiButton, AiCard, AiEyebrow, AiSentence } from '@/components/ai-card';
import { AiReport } from '@/components/ai-report';
import { LitBody } from '@/components/body/lit-body-view';
import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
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
import { getSettings, updateSetting, type Settings } from '@/db/settings';
import { getAccount } from '@/db/sync';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import { ApiError } from '@/lib/account';
import { aiBlocked, aiConsent, aiOff, requestReview } from '@/lib/ai';
import { setRange, type ReviewChange, type ReviewRequest } from '@/lib/ai-protocol';
import { weekFacts, weekSentences } from '@/lib/ai-sentences';
import { addDays, daysAgo, startOfDay, weekdayName } from '@/lib/days';
import { muscleLabel, withoutEquipment } from '@/lib/labels';
import { litWork } from '@/lib/lit-work';
import { fadeIn } from '@/lib/motion';
import { noneLeft, offerPlus, type PlusContext } from '@/lib/plus';
import type { ExerciseWork } from '@/lib/recommend';
import { parseReminderTime } from '@/lib/reminder-times';
import { setChange } from '@/lib/set-change';
import { formatSetWithUnit } from '@/lib/set-format';
import { weekDone } from '@/lib/streak';
import { formatHoursMinutes } from '@/lib/units';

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
  return settings ? <Review settings={settings} /> : null;
}

type Page = 'week' | 'bests' | 'next';

/**
 * The week in three pages: how it went, its new bests, and the next. The first two are worked out
 * here; changes to the plan come from Claude, once asked for, one at a time.
 */
function Review({ settings }: { settings: Settings }) {
  const db = useSQLiteContext();
  const c = useColors();
  const insets = useSafeAreaInsets();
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
  const [page, setPage] = useState<Page>('week');
  const [asking, setAsking] = useState(false);
  /** Why asking failed: the server said so, and nothing was used, or it didn't answer. */
  const [failed, setFailed] = useState<'answered' | 'silent' | null>(null);
  /** What was said to each change so far. */
  const [answers, setAnswers] = useState<boolean[]>([]);

  const pages: Page[] = facts && facts.recap.records.length === 0 ? ['week', 'next'] : ['week', 'bests', 'next'];
  const at = pages.indexOf(page);

  // Android back goes to the page before, and from the first, out.
  const before = at > 0 ? pages[at - 1] : null;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (before) setPage(before);
      else router.back();
      return true;
    });
    return () => sub.remove();
  }, [before]);

  if (signedIn === undefined || !stored || !facts || !stalled) {
    return <View style={[styles.fill, { backgroundColor: c.background }]} />;
  }
  const { week, review } = stored;
  const { request } = week;

  const range = `${new Date(weekStart).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${new Date(
    addDays(weekStart, 6),
  ).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  // Reviewed on Sunday, the plan is for the week to come; after that, for the one under way.
  const ahead = today < addDays(weekStart, 7) ? 'Next Week' : 'This Week';
  const say = (title: string, message?: string) =>
    confirm({ title, message, action: 'OK', destructive: false, cancel: false });

  const ask = async (): Promise<void> => {
    // As stored: carrying on after the paywall runs this again from the render it began in.
    if (!(await getSettings(db)).ai_consent) {
      const agreed = await confirm({ title: aiConsent, action: 'Continue', destructive: false });
      if (!agreed) return;
      await updateSetting(db, 'ai_consent', true);
    }
    setFailed(null);
    setAsking(true);
    try {
      const answer = await requestReview(request);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await storeReview(db, weekStart, week, answer);
    } catch (error) {
      setAsking(false);
      if (noneLeft(error)) {
        const context: PlusContext = { from: 'review', week: range, chips: weekFacts(week) };
        if (await offerPlus(error, context, say, 'You’ve used your free review.')) await ask();
      } else if (aiBlocked(error)) {
        await confirm({ title: aiOff, action: 'OK', destructive: false, cancel: false });
      } else {
        setFailed(error instanceof ApiError ? 'answered' : 'silent');
      }
    } finally {
      setAsking(false);
    }
  };

  const finish = async (chosen: ReviewChange[]) => {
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

  const change = review?.changes[answers.length];
  const cardSpace = { marginBottom: insets.bottom + spacing.md };

  let content: ReactNode;
  let action: ReactNode;
  if (page === 'week') {
    content = (
      <YourWeek recap={facts.recap} work={facts.work} week={week} stalled={stalled} settings={settings} today={today} range={range} />
    );
    action = <Button title="Next" onPress={goOn} style={styles.button} />;
  } else if (page === 'bests') {
    content = <NewBests recap={facts.recap} work={facts.work} settings={settings} />;
    action = <Button title="Next" onPress={goOn} style={styles.button} />;
  } else if (change) {
    content = <OneChange page={ahead} change={change} request={request} reviewed={review!.changes} />;
    action = (
      <>
        <Button title={actionOf(change, request)} onPress={() => answer(true)} style={styles.button} />
        <Button title="Keep as It Is" variant="neutral" onPress={() => answer(false)} style={styles.button} />
      </>
    );
  } else {
    content = <NextWeek title={ahead} planned={facts.planned} week={week} />;
    action =
      review || !week.flagged ? (
        <Button title="Done" onPress={() => finish([])} style={styles.button} />
      ) : (
        <>
          {signedIn ? (
            <Button title="Suggest Changes" onPress={ask} style={styles.button} />
          ) : (
            <Button title="Sign In to Review" onPress={() => router.push('/settings')} style={styles.button} />
          )}
          <Button title="Done" variant="neutral" onPress={() => finish([])} style={styles.button} />
        </>
      );
  }

  return (
    <View style={[styles.fill, { backgroundColor: c.background }]}>
      <StatusBar style="auto" />
      <View style={[styles.bar, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.close, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
          <Icon ios="xmark" android="close" size={18} weight="semibold" color={c.text} />
        </Pressable>
        <View style={styles.dots} accessible accessibilityLabel={`Page ${at + 1} of ${pages.length}`}>
          {pages.map((each, i) => (
            <View key={each} style={[styles.dot, { backgroundColor: i <= at ? c.text : c.track }]} />
          ))}
        </View>
        {/* As wide as Close, so the pages sit in the middle. */}
        <View style={styles.close} />
      </View>
      {asking ? (
        <AiCard style={[styles.card, cardSpace]}>
          <View style={styles.cardTop}>
            <AiEyebrow label={`Reviewing ${range}`} working />
            <View style={styles.lines}>
              {weekSentences(week).map((line, i) => (
                <AiSentence key={i} parts={line} size={26} rise delay={i * 400} />
              ))}
            </View>
          </View>
        </AiCard>
      ) : failed ? (
        <Animated.View entering={fadeIn(200)} style={[styles.card, cardSpace]}>
          <AiCard failed style={styles.fill}>
            <View style={styles.cardBody}>
              <View style={styles.cardTop}>
                {failed === 'answered' && <AiEyebrow label="Nothing was used" />}
                <AiSentence
                  parts={[
                    { text: 'Couldn’t review your week. ', strong: true },
                    {
                      text:
                        failed === 'answered' ? 'Claude didn’t give an answer back.' : 'Claude didn’t answer in time.',
                    },
                  ]}
                />
              </View>
              <AiButton title="Try Again" onPress={ask} />
            </View>
          </AiCard>
        </Animated.View>
      ) : (
        <>
          <Animated.View key={`${page}-${answers.length}`} entering={fadeIn(220)} style={styles.fill}>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {content}
            </ScrollView>
          </Animated.View>
          <View style={[styles.footer, { paddingBottom: spacing.md + insets.bottom }]}>{action}</View>
        </>
      )}
      {confirmSheet}
    </View>
  );
}

/** A page's title and figures, with the body beside them. */
function Lead({ title, dates, work, children }: { title: string; dates?: string; work: ExerciseWork[]; children?: ReactNode }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const lit = useMemo(() => litWork(work), [work]);
  return (
    <View style={styles.lead}>
      <LitBody work={lit} width={Math.min(width * 0.68, 320)} height={LEAD} style={styles.body} />
      <Text accessibilityRole="header" style={[styles.title, { color: c.text }]} maxFontSizeMultiplier={1.3}>
        {title}
      </Text>
      {dates && <Text style={[styles.what, { color: c.textSecondary }]}>{dates}</Text>}
      <View style={{ width: width * 0.5 }}>{children}</View>
    </View>
  );
}

function Figure({ value, unit, line }: { value: string; unit: string; line?: Against }) {
  const c = useColors();
  return (
    <View accessible style={styles.figure}>
      <Text style={[styles.big, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>
        {value}
      </Text>
      <Text style={[styles.what, { color: c.textSecondary }]}>{unit}</Text>
      {line && <Text style={[styles.line, { color: line.better ? c.accent : c.textSecondary }]}>{line.text}</Text>}
    </View>
  );
}

/** "3:28" for hours and minutes, or "45" under an hour. */
function hours(seconds: number): { value: string; unit: string } {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return { value: String(minutes), unit: 'min' };
  return { value: `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`, unit: 'hours' };
}

type Against = { text: string; better: boolean };

/** "+12min" against the week before; nothing without one, or for no change. */
function against(now: number, before: number | undefined, shown: (difference: number) => string): Against | undefined {
  if (before === undefined || now === before) return undefined;
  return { text: `${now > before ? '+' : '−'}${shown(Math.abs(now - before))}`, better: now > before };
}

function YourWeek({
  recap,
  work,
  week,
  stalled,
  settings,
  today,
  range,
}: {
  recap: WeekRecap;
  work: ExerciseWork[];
  week: StoredReview['week'];
  stalled: LastBest[];
  settings: Settings;
  today: number;
  range: string;
}) {
  const c = useColors();
  const { request } = week;
  const trained = weekDone(recap.workouts, recap.target);
  const [low, high] = setRange[request.goal];
  const muscles = [...request.muscles].sort((a, b) => b.done - a.done);
  const scale = Math.max(high * 1.5, ...muscles.map((m) => m.done));
  const minutes = (seconds: number) => Math.round(seconds / 60);
  const time = hours(recap.seconds);
  return (
    <>
      <Lead title="Your Week" dates={range} work={work}>
        <Figure
          value={trained.count}
          unit={trained.unit}
          line={recap.streak > 1 ? { text: `${recap.streak} weeks`, better: true } : undefined}
        />
        <Figure
          {...time}
          line={against(minutes(recap.seconds), recap.before ? minutes(recap.before.seconds) : undefined, (m) => formatHoursMinutes(m * 60))}
        />
        <Figure
          value={String(recap.bests)}
          unit={recap.bests === 1 ? 'new best' : 'new bests'}
          line={against(recap.bests, recap.before?.bests, String)}
        />
      </Lead>

      <View style={styles.section}>
        <Heading title="Sets per Muscle" detail={`${low}–${high} is ideal`} />
        {muscles.map((m) => (
          <View
            key={m.muscle}
            accessible
            accessibilityLabel={`${muscleLabel[m.muscle]}, ${m.done} sets, ${low} to ${high} is ideal`}
            style={styles.muscle}>
            <View style={styles.between}>
              <Text style={[styles.name, { color: c.text }]}>{muscleLabel[m.muscle]}</Text>
              <Text style={[styles.name, { color: c.text }]}>{m.done}</Text>
            </View>
            <View style={[styles.track, { backgroundColor: c.surface }]}>
              <View
                style={[
                  styles.ideal,
                  { backgroundColor: c.track, left: `${(low / scale) * 100}%`, width: `${((high - low) / scale) * 100}%` },
                ]}
              />
              <View style={[styles.done, { backgroundColor: c.accent, width: `${(m.done / scale) * 100}%` }]} />
            </View>
          </View>
        ))}
      </View>

      {stalled.length > 0 && (
        <View style={styles.section}>
          <Heading title="Stalled" detail="Last Best" />
          {stalled.map((lift) => {
            const exercise = request.exercises[week.exerciseIds.indexOf(lift.exercise_id)];
            return (
              <Row
                key={lift.exercise_id}
                name={withoutEquipment(exercise.name)}
                detail={formatSetWithUnit(lift.set, lift.kind, lift.unit ?? settings.unit)}
                value={daysAgo(lift.at, today)}
              />
            );
          })}
        </View>
      )}
    </>
  );
}

function NewBests({ recap, work, settings }: { recap: WeekRecap; work: ExerciseWork[]; settings: Settings }) {
  const names = new Set(recap.records.map((record) => record.name));
  return (
    <>
      <Lead title="New Bests" work={work.filter((entry) => names.has(entry.name))}>
        <Figure value={String(recap.records.length)} unit={recap.records.length === 1 ? 'lift' : 'lifts'} />
      </Lead>
      {recap.records.map((record) => {
        const unit = record.unit ?? settings.unit;
        return (
          <Row
            key={record.exercise_id}
            name={withoutEquipment(record.name)}
            big={formatSetWithUnit(record.set, record.kind, unit)}
            value={setChange(record.set, record.before, record.kind, unit).text}
            strong
          />
        );
      })}
    </>
  );
}

/** The days planned, and any whose workout has been missed two weeks running. */
function NextWeek({ title, planned, week }: { title: string; planned: Map<number, string>; week: StoredReview['week'] }) {
  const { request } = week;
  const work = useMemo(
    () =>
      request.schedule.flatMap(({ template }) =>
        request.templates[template].exercises.map(({ exercise, sets }) => {
          const { name, muscle } = request.exercises[exercise];
          return { name, muscle, sets };
        }),
      ),
    [request],
  );
  // Monday first.
  const days = [...planned].sort(([a], [b]) => ((a + 6) % 7) - ((b + 6) % 7));
  return (
    <>
      <Lead title={title} work={work}>
        {days.length > 0 && (
          <Figure value={String(days.length)} unit={days.length === 1 ? 'workout' : 'workouts'} />
        )}
      </Lead>
      {days.map(([weekday, name]) => (
        <Row
          key={weekday}
          name={name}
          detail={request.missed.includes(weekday) ? 'Missed' : undefined}
          value={weekdayName(weekday, 'long')}
        />
      ))}
    </>
  );
}

function OneChange({
  page,
  change,
  request,
  reviewed,
}: {
  page: string;
  change: ReviewChange;
  request: ReviewRequest;
  reviewed: ReviewChange[];
}) {
  const c = useColors();
  const work = useMemo(() => workOf(change, request), [change, request]);
  const { title, value } = describe(change, request);
  return (
    <>
      <Lead title={page} work={work}>
        <View style={styles.change}>
          <Text style={[styles.line, { color: c.accent }]}>{title}</Text>
          <Text style={[styles.changeValue, { color: c.text }]} maxFontSizeMultiplier={1.2}>
            {value}
          </Text>
        </View>
      </Lead>
      <Text style={[styles.what, { color: c.textSecondary }]}>{change.reason}</Text>
      <View style={styles.report}>
        <AiReport
          kind="review"
          title="Report These Changes"
          answer={reviewed.map((each) => ({ ...describe(each, request), reason: each.reason }))}
        />
      </View>
    </>
  );
}

function Heading({ title, detail }: { title: string; detail?: string }) {
  const c = useColors();
  return (
    <View style={styles.between}>
      <Text accessibilityRole="header" style={[styles.heading, { color: c.text }]}>
        {title}
      </Text>
      {detail && <Text style={[styles.detail, { color: c.textSecondary }]}>{detail}</Text>}
    </View>
  );
}

function Row({
  name,
  detail,
  big,
  value,
  strong,
}: {
  name: string;
  detail?: string;
  big?: string;
  value: string;
  strong?: boolean;
}) {
  const c = useColors();
  return (
    <View accessible style={[styles.row, (big || detail) && styles.tall]}>
      <View style={styles.fill}>
        <Text style={big ? [styles.what, { color: c.textSecondary }] : [styles.name, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
        {big && (
          <Text style={[styles.best, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {big}
          </Text>
        )}
        {detail && <Text style={[styles.detail, { color: c.textSecondary }]}>{detail}</Text>}
      </View>
      <Text style={[strong ? styles.line : styles.what, { color: strong ? c.accent : c.text }]}>{value}</Text>
    </View>
  );
}

/** How tall a page's lead is, and the body in it. */
const LEAD = 460;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dots: { flex: 1, flexDirection: 'row', gap: 6 },
  dot: { flex: 1, height: 4, borderRadius: 2 },
  card: { flex: 1, marginHorizontal: spacing.md, marginTop: spacing.md },
  cardBody: { flex: 1, justifyContent: 'space-between' },
  cardTop: { gap: 28 },
  lines: { gap: 22 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl },
  lead: { minHeight: LEAD + spacing.md },
  body: { position: 'absolute', right: -64, top: 0 },
  title: { fontSize: 34, lineHeight: 42, fontWeight: '700', letterSpacing: -0.5 },
  figure: { marginTop: 24 },
  big: { fontSize: 56, lineHeight: 62, fontWeight: '700', letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  what: { fontSize: 17, lineHeight: 22 },
  line: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  change: { marginTop: 120, gap: spacing.xs },
  changeValue: { fontSize: 40, lineHeight: 46, fontWeight: '700', letterSpacing: -1 },
  // Its own padding is for the tap, so its words line up with the ones above.
  report: { marginTop: spacing.lg, marginLeft: -spacing.md },
  section: { marginTop: 36 },
  between: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  heading: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  detail: { flexShrink: 1, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  muscle: { marginTop: 18, gap: 7 },
  name: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, justifyContent: 'center' },
  ideal: { position: 'absolute', top: 0, bottom: 0 },
  done: { height: 4, borderRadius: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  tall: { minHeight: 68 },
  best: { fontSize: 30, lineHeight: 38, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
  button: { minHeight: 56 },
});
