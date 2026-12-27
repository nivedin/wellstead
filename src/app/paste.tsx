import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AiReport } from '@/components/ai-report';
import { Stopped, Working } from '@/components/ai-work';
import { useConfirm } from '@/components/confirm';
import { FormDay, FormGroup, FormSwitch } from '@/components/form';
import { GO, GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { BarWord, Page, PageHeading, PageScroll, usePage } from '@/components/page/page';
import { EDGE, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { getExercise } from '@/db/exercises';
import { applyPasted, listLibrary, spreadWeek, toAiExercises } from '@/db/program';
import { getSettings, updateSetting } from '@/db/settings';
import { getAccount } from '@/db/sync';
import type { Exercise, Unit } from '@/db/types';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import { ApiError } from '@/lib/account';
import { aiBlocked, aiConsent, aiOff, requestPasted } from '@/lib/ai';
import { MAX_PASTE, type PastedExercise, type PastedProgram, type PastedSet } from '@/lib/ai-protocol';
import { weekdayNames } from '@/lib/days';
import { pickExercises } from '@/lib/exercise-pick';
import { supersetLabels } from '@/lib/set-format';
import { fadeIn } from '@/lib/motion';
import { pastedLines, pastedNames } from '@/lib/paste-text';
import { noneLeft, offerPlus } from '@/lib/plus';
import { formatWeight } from '@/lib/units';

/** Weekdays as `Date.getDay` numbers them, Monday first. */
const week = [1, 2, 3, 4, 5, 6, 0];

type Proposal = { program: PastedProgram; chosen: (Exercise | null)[][] };

/**
 * Wellstead Plus: a program pasted from anywhere, which Claude copies into templates, matching each exercise to
 * the library. What it couldn't match or had to guess is marked to check; nothing changes until Apply.
 */
export default function PasteScreen() {
  const db = useSQLiteContext();
  const paper = usePaper();
  const settings = useSettings();
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  const [confirm, confirmSheet] = useConfirm();

  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  /** While Claude reads: how many exercises it matches against. */
  const [reading, setReading] = useState<number | null>(null);
  const [failed, setFailed] = useState<'answered' | 'silent' | 'not_program' | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [schedule, setSchedule] = useState(false);

  if (!settings || signedIn === undefined) return <Shell />;

  const paste = (pasted: string) => setText(pasted.slice(0, MAX_PASTE));

  const read = async (): Promise<void> => {
    // As stored: carrying on after the paywall runs this again from the render it began in.
    if (!(await getSettings(db)).ai_consent) {
      const agreed = await confirm({ title: aiConsent, action: 'Continue', destructive: false });
      if (!agreed) return;
      await updateSetting(db, 'ai_consent', true);
    }
    setFailed(null);
    const library = await listLibrary(db);
    setReading(library.length);
    try {
      const program = await requestPasted({ text, unit: settings.unit, exercises: toAiExercises(library) });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSchedule(false);
      setProposal({
        program,
        chosen: program.workouts.map((w) => w.exercises.map((e) => (e.exercise === null ? null : library[e.exercise]))),
      });
    } catch (error) {
      setReading(null);
      if (noneLeft(error)) {
        const lines = text
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 4);
        const say = (title: string, message?: string) =>
          confirm({ title, message, action: 'OK', destructive: false, cancel: false });
        if (await offerPlus(error, { from: 'paste', lines }, say, 'You’ve used your free import.')) await read();
      } else if (error instanceof ApiError && error.code === 'not_program') {
        setFailed('not_program');
      } else if (aiBlocked(error)) {
        await confirm({ title: aiOff, action: 'OK', destructive: false, cancel: false });
      } else {
        setFailed(error instanceof ApiError ? 'answered' : 'silent');
      }
    } finally {
      setReading(null);
    }
  };

  if (reading !== null) {
    const title = pastedLines(text).find((l) => l.style === 'title')?.text ?? 'Your program';
    return (
      <Shell>
        <Working
          label="Reading your program"
          lines={[
            [
              { text: title.slice(0, 60), strong: true },
              { text: ', matched to your ' },
              { text: `${reading} exercises`, strong: true },
            ],
          ]}
          from="From what you pasted"
          names={pastedNames(text).slice(0, 12)}
        />
      </Shell>
    );
  }

  if (failed) {
    return (
      <Shell
        foot={
          failed === 'not_program' ? (
            <GoButton kind="edit" title="Edit Text" onPress={() => setFailed(null)} />
          ) : (
            <GoButton kind="again" title="Try Again" onPress={read} />
          )
        }>
        <Stopped
          note={failed === 'silent' ? undefined : 'Nothing was used'}
          parts={
            failed === 'not_program'
              ? [{ text: 'No program in that text.', strong: true }]
              : [
                  { text: 'Couldn’t read your program. ', strong: true },
                  { text: failed === 'answered' ? 'Claude didn’t give one back.' : 'Claude didn’t answer in time.' },
                ]
          }
        />
        {confirmSheet}
      </Shell>
    );
  }

  if (proposal) {
    const { program, chosen } = proposal;
    // Those Claude found no match for, in turn.
    const missing = chosen.flatMap((list, w) => list.flatMap((e, i) => (e === null ? [{ w, i, line: program.workouts[w].exercises[i].line }] : [])));
    const days = program.week.length ? program.week : spreadWeek(program.workouts.length);
    const names = weekdayNames('long');
    const labels = program.workouts.map((w) =>
      supersetLabels(w.exercises.map((e, i) => ({ id: String(i), superset_id: e.superset }))),
    );
    const choose = (w: number, i: number, line: string) =>
      pickExercises(
        async ([id]) => {
          const exercise = id ? await getExercise(db, id) : null;
          if (!exercise) return;
          setProposal((p) =>
            p && { ...p, chosen: p.chosen.map((list, a) => list.map((e, b) => (a === w && b === i ? exercise : e))) },
          );
        },
        { search: line },
      );
    const apply = async () => {
      await applyPasted(db, program, chosen as Exercise[][], schedule ? days : null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    };
    return (
      <Shell
        title={program.name}
        foot={
          missing.length > 0 ? (
            <GoButton
              kind="choose"
              title={`Choose ${missing.length} ${missing.length === 1 ? 'Exercise' : 'Exercises'}`}
              onPress={() => choose(missing[0].w, missing[0].i, missing[0].line)}
            />
          ) : (
            <GoButton kind="apply" title="Apply" onPress={apply} />
          )
        }>
        <Animated.View entering={fadeIn(260)} style={styles.fill}>
          <PageScroll>
            <PageHeading title={program.name}>
              <Text style={[words.text, styles.under, { color: paper.dim }]}>
                {program.workouts.length} {program.workouts.length === 1 ? 'workout' : 'workouts'}
              </Text>
            </PageHeading>
            <FormGroup style={styles.first}>
              <FormSwitch label="Use as Weekly Schedule" value={schedule} onChange={setSchedule} />
              {schedule && (
                <Animated.View entering={fadeIn(200)}>
                  {week.map((weekday, i) => {
                    const day = days.find((d) => d.weekday === weekday);
                    return <FormDay key={weekday} day={names[i]} workout={day && program.workouts[day.workout].name} />;
                  })}
                </Animated.View>
              )}
            </FormGroup>
            {program.workouts.map((workout, w) => (
              <FormGroup key={w} title={workout.name}>
                {workout.exercises.map((e, i) => (
                  <Pasted
                    key={i}
                    pasted={e}
                    exercise={chosen[w][i]}
                    superset={labels[w].get(String(i))}
                    unit={settings.unit}
                    onPress={() => choose(w, i, e.line)}
                  />
                ))}
              </FormGroup>
            ))}
            <AiReport kind="paste" title="Report This Program" answer={shownPasted(program, chosen)} style={styles.report} />
          </PageScroll>
        </Animated.View>
      </Shell>
    );
  }

  const typing = editing || !text;
  return (
    <Shell
      typed
      actions={!typing && <BarWord title="Clear" onPress={() => setText('')} />}
      foot={
        !text ? (
          <PasteButton onPaste={paste} />
        ) : signedIn ? (
          <GoButton kind="read" title="Read Program" onPress={read} />
        ) : (
          <GoButton kind="sign-in" title="Sign In to Read" onPress={() => router.push('/settings')} />
        )
      }>
      {typing ? (
        <Typing text={text} onChange={paste} focused={editing} onFocused={setEditing} />
      ) : (
        <PageScroll>
          <PageHeading title={TITLE} />
          <Pressable accessibilityRole="button" accessibilityLabel="Edit" onPress={() => setEditing(true)} style={styles.text}>
            {/* One text, laid out as it is while it's typed: nothing moves between reading and changing it. */}
            <Text style={[styles.line, { color: paper.ink }]}>
              {pastedLines(text).map((line, i) => (
                <Text key={i} style={(line.style === 'title' || line.style === 'heading') && styles.strong}>
                  {i > 0 && '\n'}
                  {line.text}
                </Text>
              ))}
            </Text>
          </Pressable>
        </PageScroll>
      )}
      {confirmSheet}
    </Shell>
  );
}

const TITLE = 'Paste a Program';

type ShellProps = { title?: string; actions?: ReactNode; foot?: ReactNode; typed?: boolean; children?: ReactNode };

/** The page itself, whatever it's at. */
function Shell({ title = TITLE, children, ...page }: ShellProps) {
  return (
    <Page over leave="close" title={title} {...page}>
      {children}
    </Page>
  );
}

type TypingProps = { text: string; onChange: (text: string) => void; focused: boolean; onFocused: (focused: boolean) => void };

/** The text to type or change, which scrolls in what the keyboard leaves of the page. */
function Typing({ text, onChange, focused, onFocused }: TypingProps) {
  const c = useColors();
  const paper = usePaper();
  const { heading, end } = usePage();
  const [keys, setKeys] = useState(0);
  useEffect(() => {
    const ios = process.env.EXPO_OS === 'ios';
    const up = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setKeys(e.endCoordinates.height));
    const down = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeys(0));
    return () => {
      up.remove();
      down.remove();
    };
  }, []);
  return (
    <View style={[styles.fill, { paddingTop: heading, paddingBottom: keys > 0 ? keys + GO + 30 : end - 30 }]}>
      <PageHeading title={TITLE} />
      <TextInput
        value={text}
        onChangeText={onChange}
        multiline
        autoFocus={focused}
        autoCorrect={false}
        onFocus={() => onFocused(true)}
        onBlur={() => onFocused(false)}
        accessibilityLabel="Program"
        selectionColor={c.accent}
        style={[styles.line, styles.input, { color: paper.ink }]}
      />
    </View>
  );
}

type PastedProps = { pasted: PastedExercise; exercise: Exercise | null; superset?: string; unit: Unit; onPress: () => void };

/** An exercise as it was read, to change for another: what's to check about it is in the accent. */
function Pasted({ pasted, exercise, superset, unit, onPress }: PastedProps) {
  const c = useColors();
  const paper = usePaper();
  const note = checkNote(pasted);
  const more = detail(pasted, superset);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.told}>
        <Text style={[words.text, exercise === null && words.strong, { color: exercise ? paper.ink : c.accent }]}>
          {exercise ? exercise.name : 'Choose Exercise'}
        </Text>
        {exercise === null ? (
          <Text numberOfLines={1} style={[words.small, { color: paper.dim }]}>
            “{pasted.line}”
          </Text>
        ) : (
          note && <Text style={[words.small, { color: c.accent }]}>{note}</Text>
        )}
        {more && (
          <Text numberOfLines={1} style={[words.small, { color: paper.dim }]}>
            {more}
          </Text>
        )}
      </View>
      <Text style={[words.text, { color: paper.dim }]}>{dose(pasted, exercise, unit)}</Text>
    </Pressable>
  );
}

/**
 * Paste, as the system draws it on iPhone, so iOS doesn't ask to allow pasting; elsewhere a button that reads
 * the clipboard.
 */
function PasteButton({ onPaste }: { onPaste: (text: string) => void }) {
  const paper = usePaper();
  const { width } = useWindowDimensions();
  if (process.env.EXPO_OS === 'ios' && Clipboard.isPasteButtonAvailable) {
    return (
      <Clipboard.ClipboardPasteButton
        acceptedContentTypes={['plain-text']}
        backgroundColor={paper.dark ? '#FFFFFF' : '#131316'}
        foregroundColor={paper.goInk}
        cornerStyle="capsule"
        displayMode="iconAndLabel"
        onPress={(data) => {
          if (data.type === 'text') onPaste(data.text);
        }}
        style={{ width: width - EDGE * 2, height: GO }}
      />
    );
  }
  return <GoButton kind="paste" title="Paste" onPress={async () => onPaste(await Clipboard.getStringAsync())} />;
}

/** What to check on a matched exercise: a load given as a percentage, or what Claude guessed. */
function checkNote(e: PastedExercise): string | null {
  const percent = e.sets.find((set) => set.percent != null && set.weight_kg == null)?.percent;
  const parts = [percent != null ? `${percent}% · no weight` : null, e.doubt].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** What else was copied: warm-ups, its place in a superset, and its note. */
function detail(e: PastedExercise, label: string | undefined): string | null {
  const warmups = e.sets.filter((set) => set.tag === 'warmup').length;
  const parts = [
    warmups > 0 ? `${warmups} warm-up${warmups > 1 ? 's' : ''}` : null,
    label ? `Superset ${label}` : null,
    e.note,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** The working sets: "4 × 6–8", "3 × 30 s", "5 × 5 · 100 kg", or each set's reps when they differ: "12, 10, 8". */
function dose(e: PastedExercise, exercise: Exercise | null, unit: Unit): string {
  const sets = e.sets.filter((set) => set.tag !== 'warmup');
  if (sets.length === 0) return `${e.sets.length} sets`;
  const timed = exercise ? exercise.kind === 'duration' : sets.every((set) => set.seconds != null && set.reps == null);
  const amount = (set: PastedSet) =>
    timed
      ? set.seconds != null
        ? `${set.seconds} s`
        : null
      : set.reps != null
        ? `${set.reps}${set.reps_high != null ? `–${set.reps_high}` : ''}`
        : null;
  const weighed = !exercise || exercise.kind === 'weight_reps';
  const weight = (set: PastedSet) => (weighed && set.weight_kg != null ? `${formatWeight(set.weight_kg, unit)} ${unit}` : null);
  const first = sets[0];
  const alike = sets.every((set) => amount(set) === amount(first) && weight(set) === weight(first));
  if (!alike) return sets.map((set) => amount(set) ?? '–').join(', ');
  const each = amount(first);
  const base = each ? `${sets.length} × ${each}` : `${sets.length} sets`;
  return weight(first) ? `${base} · ${weight(first)}` : base;
}

/** The pasted program as the screen shows it, each exercise by the name it's matched to: what a report sends. */
function shownPasted(program: PastedProgram, chosen: (Exercise | null)[][]) {
  return {
    ...program,
    workouts: program.workouts.map((w, i) => ({
      ...w,
      exercises: w.exercises.map((e, j) => ({ ...e, exercise: chosen[i][j]?.name ?? null })),
    })),
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  under: { marginTop: 4 },
  first: { marginTop: 14 },
  report: { marginTop: 32, marginLeft: EDGE },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 56, paddingVertical: 9 },
  told: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.55 },
  text: { marginTop: 18, paddingHorizontal: EDGE },
  line: { fontSize: 17, lineHeight: 28, letterSpacing: -0.2 },
  strong: { fontWeight: '700' },
  input: { flex: 1, marginTop: 18, paddingHorizontal: EDGE, paddingVertical: 0, textAlignVertical: 'top' },
});
