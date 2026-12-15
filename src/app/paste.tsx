import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import {
  type ColorValue,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AiButton, AiCard, AiCycle, AiEyebrow, AiNote, AiRule, AiSentence } from '@/components/ai-card';
import { AiReport } from '@/components/ai-report';
import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { FormGroup, FormSwitch } from '@/components/form';
import { Icon } from '@/components/icon';
import { radius, spacing, useColors } from '@/constants/theme';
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
  const c = useColors();
  const insets = useSafeAreaInsets();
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

  if (!settings || signedIn === undefined) return null;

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

  const header = (
    <Stack.Screen
      options={{
        title: 'Paste a Program',
        headerRight:
          Platform.OS === 'ios'
            ? () => <Button title="Cancel" size="small" variant="plain" header onPress={() => router.back()} />
            : undefined,
      }}
    />
  );
  const footerPadding = { paddingBottom: spacing.md + insets.bottom };
  const cardSpace = { marginBottom: insets.bottom + spacing.md };

  if (reading !== null) {
    const title = pastedLines(text).find((l) => l.style === 'title')?.text ?? 'Your program';
    const names = pastedNames(text);
    return (
      <View style={styles.fill}>
        {header}
        <AiCard style={[styles.card, cardSpace]}>
          <View style={styles.cardBody}>
            <View style={styles.cardTop}>
              <AiEyebrow label="Reading your program" working />
              <AiSentence
                parts={[
                  { text: title.slice(0, 60), strong: true },
                  { text: ', matched to your ' },
                  { text: `${reading} exercises`, strong: true },
                ]}
                rise
              />
            </View>
            <View style={styles.cardFoot}>
              <AiRule />
              <AiNote>From what you pasted</AiNote>
              {names.length > 0 && <AiCycle names={names.slice(0, 12)} />}
            </View>
          </View>
        </AiCard>
      </View>
    );
  }

  if (failed) {
    const sentence =
      failed === 'not_program'
        ? [{ text: 'No program in that text.', strong: true }]
        : [
            { text: 'Couldn’t read your program. ', strong: true },
            { text: failed === 'answered' ? 'Claude didn’t give one back.' : 'Claude didn’t answer in time.' },
          ];
    return (
      <View style={styles.fill}>
        {header}
        <Animated.View entering={fadeIn(200)} style={[styles.card, cardSpace]}>
          <AiCard failed style={styles.fill}>
            <View style={styles.cardBody}>
              <View style={styles.cardTop}>
                {failed !== 'silent' && <AiEyebrow label="Nothing was used" />}
                <AiSentence parts={sentence} />
              </View>
              {failed === 'not_program' ? (
                <AiButton title="Edit Text" onPress={() => setFailed(null)} />
              ) : (
                <AiButton title="Try Again" onPress={read} />
              )}
            </View>
          </AiCard>
        </Animated.View>
        {confirmSheet}
      </View>
    );
  }

  if (proposal) {
    const { program, chosen } = proposal;
    const missing = chosen.flat().filter((e) => e === null).length;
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
      if (missing > 0) return;
      await applyPasted(db, program, chosen as Exercise[][], schedule ? days : null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    };
    return (
      <View style={styles.fill}>
        {header}
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
          <AiCard style={styles.programCard}>
            <View style={styles.cardBody}>
              <AiNote>
                Pasted · {program.workouts.length} {program.workouts.length === 1 ? 'workout' : 'workouts'}
              </AiNote>
              <Text style={styles.programName}>{program.name}</Text>
            </View>
          </AiCard>

          {schedule && (
            <Animated.View entering={fadeIn(200)}>
              <FormGroup title="Week">
                {week.map((weekday, i) => {
                  const day = days.find((d) => d.weekday === weekday);
                  return (
                    <View key={weekday} style={[styles.row, i > 0 && separator(c.separator)]}>
                      <Text style={[styles.rowLabel, { color: c.text }]}>{names[i]}</Text>
                      <Text style={[styles.rowValue, { color: day ? c.text : c.textSecondary }]}>
                        {day ? program.workouts[day.workout].name : 'Rest'}
                      </Text>
                    </View>
                  );
                })}
              </FormGroup>
            </Animated.View>
          )}

          {program.workouts.map((workout, w) => (
            <View key={w} style={styles.workout}>
              <Text style={[styles.workoutName, { color: c.accent }]}>{workout.name}</Text>
              <View style={[styles.group, { backgroundColor: c.surface }]}>
                {workout.exercises.map((e, i) => {
                  const exercise = chosen[w][i];
                  const note = checkNote(e);
                  const more = detail(e, labels[w].get(String(i)));
                  return (
                    <Pressable
                      key={i}
                      accessibilityRole="button"
                      onPress={() => choose(w, i, e.line)}
                      style={({ pressed }) => [
                        styles.row,
                        i > 0 && separator(c.separator),
                        pressed && { backgroundColor: c.separator },
                      ]}>
                      {(exercise === null || note) && <View style={[styles.dot, { backgroundColor: c.accent }]} />}
                      <View style={styles.rowText}>
                        {exercise ? (
                          <Text style={[styles.rowLabel, { color: c.text }]} numberOfLines={1}>
                            {exercise.name}
                          </Text>
                        ) : (
                          <Text style={[styles.rowLabel, styles.choose, { color: c.accent }]}>Choose Exercise</Text>
                        )}
                        {exercise === null ? (
                          <Text style={[styles.rowNote, { color: c.textSecondary }]} numberOfLines={1}>
                            “{e.line}”
                          </Text>
                        ) : (
                          note && (
                            <Text style={[styles.rowNote, { color: c.accent }]} numberOfLines={1}>
                              {note}
                            </Text>
                          )
                        )}
                        {more && (
                          <Text style={[styles.rowNote, { color: c.textSecondary }]} numberOfLines={1}>
                            {more}
                          </Text>
                        )}
                      </View>
                      <Text style={[styles.rowValue, { color: c.textSecondary }]}>
                        {dose(e, exercise, settings.unit)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
          <AiReport kind="paste" title="Report This Program" answer={shownPasted(program, chosen)} />
        </ScrollView>
        <View style={[styles.footer, footerPadding]}>
          <FormGroup>
            <FormSwitch label="Use as Weekly Schedule" value={schedule} onChange={setSchedule} />
          </FormGroup>
          <Button
            title={
              missing > 0 ? `Choose ${missing} ${missing === 1 ? 'Exercise' : 'Exercises'} to Apply` : 'Apply'
            }
            disabled={missing > 0}
            onPress={apply}
          />
        </View>
      </View>
    );
  }

  const lines = pastedLines(text);
  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {header}
      <View style={[styles.page, { backgroundColor: c.surface }]}>
        {editing || !text ? (
          <TextInput
            value={text}
            onChangeText={paste}
            multiline
            autoFocus={editing}
            autoCorrect={false}
            onBlur={() => setEditing(false)}
            accessibilityLabel="Program"
            style={[styles.input, { color: c.text }]}
          />
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.pageText}>
              <Pressable accessibilityRole="button" accessibilityLabel="Edit" onPress={() => setEditing(true)}>
                {lines.map((line, i) =>
                  line.style === 'blank' ? (
                    <View key={i} style={styles.blank} />
                  ) : (
                    <Text
                      key={i}
                      style={[
                        line.style === 'title' ? styles.title : styles.line,
                        line.style === 'heading' && styles.heading,
                        { color: line.style === 'line' ? c.textSecondary : c.text },
                      ]}>
                      {line.text}
                    </Text>
                  ),
                )}
              </Pressable>
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear"
              hitSlop={8}
              onPress={() => setText('')}
              style={[styles.clear, { backgroundColor: c.background }]}>
              <Icon ios="xmark" android="close" size={12} color={c.textSecondary} />
            </Pressable>
          </>
        )}
      </View>
      <View style={[styles.footer, footerPadding]}>
        {!text ? (
          <PasteButton onPaste={paste} />
        ) : signedIn ? (
          <Button title="Read Program" onPress={read} />
        ) : (
          <Button title="Sign In to Read" onPress={() => router.push('/settings')} />
        )}
      </View>
      {confirmSheet}
    </KeyboardAvoidingView>
  );
}

/**
 * Paste, as the system draws it on iPhone, so iOS doesn't ask to allow pasting; elsewhere a button that reads
 * the clipboard.
 */
function PasteButton({ onPaste }: { onPaste: (text: string) => void }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  if (Platform.OS === 'ios' && Clipboard.isPasteButtonAvailable) {
    return (
      <Clipboard.ClipboardPasteButton
        acceptedContentTypes={['plain-text']}
        backgroundColor={c.accentFill}
        foregroundColor={c.onAccent}
        cornerStyle="capsule"
        displayMode="iconAndLabel"
        onPress={(data) => {
          if (data.type === 'text') onPaste(data.text);
        }}
        style={{ width: width - spacing.md * 2, height: 52 }}
      />
    );
  }
  return <Button title="Paste" onPress={async () => onPaste(await Clipboard.getStringAsync())} />;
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
  const weight = (set: PastedSet) => (weighed && set.weight_kg != null ? formatWeight(set.weight_kg, unit) : null);
  const first = sets[0];
  const alike = sets.every((set) => amount(set) === amount(first) && weight(set) === weight(first));
  if (!alike) return sets.map((set) => amount(set) ?? '–').join(', ');
  const each = amount(first);
  const base = each ? `${sets.length} × ${each}` : `${sets.length} sets`;
  return weight(first) ? `${base} · ${weight(first)}` : base;
}

const separator = (color: ColorValue) => ({ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color });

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
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.lg },
  footer: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.sm },
  card: { flex: 1, marginHorizontal: spacing.md, marginTop: spacing.sm },
  cardBody: { flex: 1, justifyContent: 'space-between' },
  cardTop: { gap: 28 },
  cardFoot: { gap: 10 },
  programCard: { height: 160 },
  programName: { color: '#FFFFFF', fontSize: 32, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6 },
  group: { borderRadius: radius.group, borderCurve: 'continuous', overflow: 'hidden' },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowText: { flex: 1, minWidth: 0 },
  rowLabel: { fontSize: 17 },
  choose: { fontWeight: '600' },
  rowNote: { fontSize: 15, marginTop: 2 },
  rowValue: { fontSize: 17, fontVariant: ['tabular-nums'] },
  dot: { width: 8, height: 8, borderRadius: 4 },
  workout: { gap: spacing.sm },
  workoutName: { fontSize: 22, fontWeight: '700' },
  page: {
    flex: 1,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  input: { flex: 1, padding: spacing.md, fontSize: 17, lineHeight: 24, textAlignVertical: 'top' },
  pageText: { padding: spacing.md, paddingRight: 48 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 },
  line: { fontSize: 17, lineHeight: 24 },
  heading: { fontWeight: '700' },
  blank: { height: 14 },
  clear: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
