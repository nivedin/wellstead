import * as Haptics from 'expo-haptics';
import { Stack, useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { useConfirm } from '@/components/confirm';
import { Picks } from '@/components/empty-workout';
import { GlidePage, Glides } from '@/components/glide/glide';
import { UndoAt } from '@/components/undo';
import { VoiceButton } from '@/components/voice-button';
import { useColors } from '@/constants/theme';
import { fillSets } from '@/db/recommend';
import { updateSetting, type Settings } from '@/db/settings';
import type { SetValues, WorkoutSet } from '@/db/types';
import { useDb } from '@/db/use-db';
import { useQuery } from '@/db/use-query';
import {
  addExercisesToWorkout,
  adjustRest,
  createSuperset,
  endRest,
  getPreviousWorkout,
  leaveSuperset,
  logSpokenSet,
  matchPrevious,
  type WorkoutDetail,
} from '@/db/workouts';
import { pickExercises } from '@/lib/exercise-pick';
import { entryText, MAX_TEXT_SCALE, pressKey, startEntry, type Entry as Typed, type FieldKind, type Key } from '@/lib/keypad';
import { withoutEquipment } from '@/lib/labels';
import { fadeIn, fadeOut } from '@/lib/motion';
import { workedMuscles } from '@/lib/muscle-progress';
import { groupOf, setAfter, type Entry, type Now } from '@/lib/one/now';
import { orderOf, type Order } from '@/lib/one/orders';
import { exerciseGlow, glowOf, lookOf } from '@/lib/one/scenes';
import { useSeconds } from '@/lib/one/use-seconds';
import { filledFrom, platesShown, typedText, typedValue } from '@/lib/one/values';
import {
  gainOn,
  heroOf,
  heroText,
  logTitle,
  setTitle,
  spokenTime,
  spokenValues,
  spokenWeight,
  totalGain,
  totalsOf,
  wholeWeight,
} from '@/lib/one/words';
import { recordSetId } from '@/lib/progress';
import { setsToFill, type Suggestion } from '@/lib/progression';
import { restAfter, restOnceLogged } from '@/lib/rest-after';
import { openHowTo, replaceExercise, ticked } from '@/lib/set-log';
import { formatSet, formatSetWithUnit, hasValues, isAssisted, repsWord, setFields } from '@/lib/set-format';
import { startStopwatch, stopStopwatch, useRunning } from '@/lib/stopwatch';
import { setInHand } from '@/lib/table/hand';
import { platesText, stepBy } from '@/lib/table/words';
import { formatDuration, toDisplayWeight } from '@/lib/units';
import { useBack } from '@/lib/use-back';
import { useLiveHeart } from '@/lib/use-live-heart';
import { useNow } from '@/lib/use-now';
import { lastChecked } from '@/lib/voice-set';
import { setVoicePause, type VoicePause } from '@/lib/voice-state';
import { focusOn, useWorkoutFocus } from '@/lib/workout-focus';

import { GO, GoButton, StepButton, Swap } from './controls';
import { Head, HEAD } from './head';
import { Figure, Heart, Reps, Side, Sums } from './middle';
import { NumberArea } from './number-area';
import { Pad, PAD } from './pad';
import { pageOf } from './page';
import { usePaper } from './paper';
import { Popover, type Choice } from './popover';
import { ExercisesSheet, SetsSheet } from './sheets';
import { Stage, type Showing } from './stage';
import { useDarkroom } from './studio/darkroom';
import { useDraft } from './use-draft';
import { useTouched } from './use-touched';

type Props = {
  /** How large it is, where that's known before it's laid out. */
  size?: { width: number; height: number };
  workout: WorkoutDetail;
  settings: Settings;
  /** Last time's sets, the best set before and what to try, for each exercise. */
  previous: Map<string, WorkoutSet[]> | undefined;
  earlierBest: Map<string, number | null> | undefined;
  targets: Map<string, Suggestion | null> | undefined;
  /** The page's confirmation sheet. */
  confirm: ReturnType<typeof useConfirm>[0];
  onFinish: () => void;
  onMinimize: () => void;
  voicePause: VoicePause | null;
};

/** Until the page has a size. */
const NOWHERE = { width: 0, height: 0 };

const none: SetValues = { weight_kg: null, reps: null, seconds: null };
const column = { weight: 'weight_kg', reps: 'reps', time: 'seconds' } as const;

/** What the hands are doing with the number: changing it by steps, or typing it. */
type Hand = { setId: string } & ({ kind: 'change'; changed: boolean } | { kind: 'type'; field: FieldKind; typed: Typed; was: number | null });

/** The weight goes back to being the weight this long after its last change; it waits longer for the first. */
const SETTLES = 2800;
const WAITS = 6000;
/** How high the line under the name is, and the box round it that takes a finger. */
const LINE = 26;
const LINK = 44;

const ease = Easing.bezier(0.32, 0.72, 0, 1);

/** The workout one thing at a time: the set to do, then its rest, then the next one, till there's nothing left. */
export function OneAtATime({
  size: known,
  workout,
  settings,
  previous,
  earlierBest,
  targets,
  confirm,
  onFinish,
  onMinimize,
  voicePause,
}: Props) {
  const db = useDb();
  const c = useColors();
  const paper = usePaper();
  const still = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height: tall } = useWindowDimensions();
  const focused = useIsFocused();
  const [size, setSize] = useState(known ?? null);

  const focus = useWorkoutFocus(workout.id);
  const clock = useRunning();
  const now = setInHand(workout, focus, clock?.setId ?? null);
  const set = now?.set ?? null;
  const last = lastChecked(workout);
  const empty = workout.exercises.length === 0;
  const running = clock !== null && clock.setId === set?.id ? clock.startedAt : null;
  const resting = workout.rest_ends_at != null && running === null;

  const { patch, newest, edit, save } = useDraft(set);
  const exercise = now?.entry.exercise;
  const unit = exercise?.unit ?? settings.unit;
  const matchOf = ({ entry, set }: Now) => matchPrevious(entry.sets, previous?.get(entry.exercise_id) ?? []).get(set.id);
  const match = now ? matchOf(now) : undefined;
  const ownWith = (patch: Partial<SetValues>): SetValues =>
    set ? { weight_kg: set.weight_kg, reps: set.reps, seconds: set.seconds, ...patch } : none;
  const own = ownWith(patch);
  const values = filledFrom(own, match);
  const timed = exercise?.kind === 'duration';
  const weighed =
    now !== null && setFields(now.entry.exercise, [...now.entry.sets, values]).includes('weight');
  // A hold that's just been stopped stays as it was till the next set is up.
  const [stopped, setStopped] = useState<{ setId: string; startedAt: number; seconds: number } | null>(null);
  if (stopped && stopped.setId !== set?.id) setStopped(null);
  const over = stopped && stopped.setId === set?.id ? stopped : null;
  const startedAt = over?.startedAt ?? running;
  const counted = useSeconds(running);
  const held = over?.seconds ?? counted;

  const { drawn: hand, latest, set: setHand, drop } = useTouched<Hand>();
  if (hand && (resting || hand.setId !== set?.id)) drop();
  const doing = hand && !resting && hand.setId === set?.id ? hand : null;
  // Which way the number last went, for its figures to roll.
  const [by, setBy] = useState(0);

  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<'sets' | 'exercises' | 'partner' | null>(null);
  const [fixing, setFixing] = useState<{ entryId: string; setId: string | null } | null>(null);
  // What to open once the sheet has gone: over it, it would go with it.
  const after = useRef<(() => void) | null>(null);

  // ---- What it shows

  const resters = last ?? now;
  // Moved on to another exercise, it's that one the rest is before.
  const movingOn =
    resting &&
    now !== null &&
    last !== null &&
    now.entry.id !== last.entry.id &&
    !(last.entry.superset_id && now.entry.superset_id === last.entry.superset_id);
  /** The exercise the page is about: what the menu's choices are for. */
  const about: Entry | null = resting && !movingOn ? (resters?.entry ?? null) : (now?.entry ?? null);
  const group = about ? groupOf(workout, about) : [];
  const partners = group.length === 2 ? group : about ? [about] : [];

  const hero = exercise ? heroOf(exercise.kind, weighed) : 'weight';
  const typing = doing?.kind === 'type' ? doing : null;
  const shown = exercise ? heroShown() : { figures: '', word: '', known: true };
  function heroShown(): { figures: string; word: string; known: boolean } {
    if (typing) {
      const text = entryText(typing.field, typing.typed.text);
      const word = typing.field === 'weight' ? unit : typing.field === 'reps' ? repsWord(own.reps) : '';
      const bare = text === '' || text === '0' || typing.field !== 'weight' || exercise!.kind !== 'bodyweight_reps';
      const sign = bare ? '' : text.startsWith('-') || isAssisted(exercise!) ? '−' : '+';
      const zero = typing.field === 'time' ? '0:00' : '0';
      return { figures: sign + (text.replace('-', '') || zero), word, known: text !== '' && !typing.typed.fresh };
    }
    if (hero === 'time') return { figures: formatDuration(held), word: '', known: true };
    return heroText(hero, values, exercise!, unit);
  }
  const weight = toDisplayWeight(values.weight_kg ?? 0, unit);
  const plates = weighed ? platesShown(exercise!, weight, unit) : [];
  /** What's said of them, for a weight they make: see `platesText`. */
  const load = weighed ? platesText(exercise!, weight, unit) : null;
  const goal = values.seconds;

  // The pictures the phone draws: this set's, and the one's that comes after it.
  const scene = resting ? 'rest' : empty ? 'empty' : now === null ? 'end' : `set:${now.set.id}`;
  const next = now ? setAfter(workout, now) : null;
  const pictureOf = ({ entry }: Now, plates: number[]): Order | null =>
    lookOf(entry.exercise) === 'drawn' ? orderOf(entry.exercise, plates, entry.exercise.unit ?? settings.unit, paper.dark) : null;
  const picture = now && pictureOf(now, plates);
  const upNext = next && pictureOf(next, platesOf(next));
  function platesOf({ entry, set }: Now): number[] {
    const own = entry.exercise.unit ?? settings.unit;
    const { weight_kg } = filledFrom(set, matchOf({ entry, set }));
    return platesShown(entry.exercise, toDisplayWeight(weight_kg ?? 0, own), own);
  }
  const draws = useDarkroom([picture, upNext].filter((order) => order !== null), scene, !focused);

  const everything = workedMuscles(
    workout.exercises.map((e) => ({
      name: e.exercise.name,
      muscle: e.exercise.muscle,
      sets: e.sets.filter((s) => s.completed_at != null && s.tag !== 'warmup').length,
    })),
  );
  const minute = useNow(now === null && !empty, 10_000);
  const totals = totalsOf(workout, minute);
  const before = useQuery((db) => getPreviousWorkout(db, workout.id), [workout.id], { live: false });
  const lifted = totals.volumeKg > 0;

  const showing: Showing = resting
    ? {
        key: scene,
        kind: 'rest',
        glow: resters ? exerciseGlow(resters.entry.exercise) : glowOf(everything),
        endsAt: workout.rest_ends_at!,
        total: workout.rest_seconds ?? 1,
      }
    : empty
      ? { key: scene, kind: 'empty', glow: glowOf([]) }
      : now === null
        ? {
            key: scene,
            kind: 'end',
            glow: glowOf(everything),
            figures: lifted ? wholeWeight(totals.volumeKg, settings.unit) : String(totals.minutes),
            word: lifted ? settings.unit : 'min',
          }
        : {
            key: scene,
            kind: 'set',
            glow: exerciseGlow(now.entry.exercise),
            look: (draws && picture) || lookOf(now.entry.exercise, false),
            ...shown,
            by,
            changing: doing?.kind === 'change',
            typing: typing ? (typing.field === 'weight' ? 'weight' : 'other') : null,
            plates,
            unit,
            hold: timed ? { startedAt, goal: goal ?? 60 } : null,
          };

  const straight = now && group.length > 1 && restAfter(workout, now.entry, settings.default_rest_seconds) === 0;
  const partner = straight && next && next.entry.id !== now.entry.id ? next.entry.exercise.name : undefined;
  const mode = resting
    ? 'rest'
    : empty
      ? 'empty'
      : now === null
        ? 'end'
        : typing
          ? 'type'
          : timed
            ? startedAt === null
              ? 'ready'
              : 'hold'
            : doing
              ? 'change'
              : 'log';

  // ---- What it does

  const say = (text: string) => AccessibilityInfo.announceForAccessibility(text);

  const close = () => {
    save();
    setHand(null);
  };

  const type = (field: FieldKind) => {
    if (!set || !exercise) return;
    Haptics.selectionAsync();
    setBy(0);
    const from = ownWith(newest());
    setHand({
      setId: set.id,
      kind: 'type',
      field,
      typed: startEntry(field, typedText(field, filledFrom(from, match), unit, exercise)),
      was: from[column[field]],
    });
  };

  const press = (key: Key) => {
    const at = latest();
    if (at?.kind !== 'type' || !exercise) return;
    const typed = pressKey(at.field, at.typed, key);
    setHand({ ...at, typed });
    // Nothing typed is what it was, whichever way the keys are left.
    edit(typed.text === '' ? { [column[at.field]]: at.was } : typedValue(at.field, entryText(at.field, typed.text), unit, exercise), true);
  };

  const step = (field: FieldKind, direction: 1 | -1) => {
    if (!set || !exercise) return;
    const next = stepBy(field, filledFrom(ownWith(newest()), match), direction, unit, exercise);
    if (!next) return;
    Haptics.selectionAsync();
    setBy(direction);
    edit(next);
    // The bell moves with the time to hold for.
    if (field === 'time' && startedAt !== null) startStopwatch(db, set.id, next.seconds!, startedAt);
  };

  const change = (direction?: 1 | -1) => {
    if (!set) return;
    if (direction === undefined) Haptics.selectionAsync();
    else step('weight', direction);
    setHand({ setId: set.id, kind: 'change', changed: direction !== undefined });
  };

  const rest = async (delta: number) => {
    Haptics.selectionAsync();
    await adjustRest(db, workout.id, delta);
  };

  const log = async (measured: Partial<SetValues> = {}) => {
    if (!now) return;
    const logged = filledFrom({ ...ownWith(newest()), ...measured }, match);
    if (!hasValues(logged, now.entry.exercise.kind)) {
      // Nothing to log yet: straight to what's missing.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      type(timed ? 'time' : 'reps');
      return;
    }
    ticked();
    setHand(null);
    const restSeconds = restOnceLogged(workout, now, settings.default_rest_seconds);
    say(`${setTitle(now.entry.sets, now.set)} logged.${restSeconds > 0 ? ` Rest ${spokenTime(restSeconds)}.` : ''}`);
    await save();
    await logSpokenSet(db, {
      workoutId: workout.id,
      setId: now.set.id,
      values: measured,
      fill: filledFrom(none, match),
      kind: now.entry.exercise.kind,
      restSeconds,
    });
  };

  const go = () => {
    if (mode === 'empty') return add();
    if (mode === 'end') return onFinish();
    if (mode === 'rest') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      endRest(db, workout.id);
      return;
    }
    if (mode === 'ready') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      save();
      startStopwatch(db, now!.set.id, goal);
      return;
    }
    if (mode === 'hold') {
      // Under a second is a slip, and it waits to be started again.
      const setId = now!.set.id;
      const seconds = stopStopwatch(setId);
      if (seconds == null) return;
      setStopped({ setId, startedAt: startedAt!, seconds });
      log({ seconds }).catch(() => setStopped(null));
      return;
    }
    log();
  };

  const add = () =>
    pickExercises(db, (ids) => addExercisesToWorkout(db, workout.id, ids), {
      around: workout.exercises.map((e) => e.exercise_id),
    });

  const openSets = (entryId: string, setId: string | null) => {
    if (doing) close();
    Haptics.selectionAsync();
    setFixing({ entryId, setId });
    setSheet('sets');
  };
  /** Making or leaving a superset would move on to another exercise, in place of the one it was done from. */
  const stay = () => {
    if (now && !resting) focusOn(workout.id, now.entry.id);
  };
  const openAbout = () => about && openSets(about.id, resting && !movingOn ? (last?.set.id ?? null) : set!.id);

  // The weight goes back to being the weight once it's left alone.
  const settled = useEffectEvent(close);
  const wait = doing?.kind === 'change' ? (doing.changed ? SETTLES : WAITS) : null;
  useEffect(() => {
    if (wait === null) return;
    const timer = setTimeout(() => settled(), wait);
    return () => clearTimeout(timer);
  }, [wait, values.weight_kg]);

  // Android's back leaves the number before it leaves the page.
  useBack(close, doing !== null);

  // What comes up next is said, for a page that changes by itself.
  const sayNext = useEffectEvent(() => {
    if (now && !resting) say(`${withoutEquipment(now.entry.exercise.name)}. ${setTitle(now.entry.sets, now.set)}. ${spokenValues(values, now.entry.exercise.kind, unit)}.`);
    else if (now === null && !empty && !resting) say('All sets done.');
  });
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else sayNext();
  }, [showing.key]);

  // ---- Where it is

  const heart = useLiveHeart(workout.id, focused && resting);
  const bpm = heart?.at(-1)?.[1];
  const raise = useAnimatedStyle(() => ({
    transform: [{ translateY: withTiming(sheet && !still ? -10 : 0, { duration: 420, easing: ease }) }],
  }));

  // Chosen from the table, it's in the table's sheet, which has no status bar to clear.
  const top = Platform.OS === 'ios' && size && size.height < tall ? 5 : insets.top;
  const { head: headTop, info: infoTop, go: goBottom, row: rowBottom, fit } = pageOf(size ?? NOWHERE, insets, top);

  const choices: Choice[][] = [
    about
      ? [
          { title: 'How To', icon: { ios: 'play.circle', android: 'play_circle' }, onPress: () => openHowTo(db, about.exercise_id) },
          { title: 'Sets', icon: { ios: 'list.bullet', android: 'format_list_bulleted' }, onPress: openAbout },
        ]
      : [],
    empty
      ? []
      : [
          {
            title: 'Exercises',
            icon: { ios: 'text.line.first.and.arrowtriangle.forward', android: 'list_alt' },
            onPress: () => setSheet('exercises'),
          },
        ],
    about
      ? [
          ...(workout.exercises.length > 1 && !about.superset_id
            ? [
                {
                  title: 'Superset With',
                  icon: { ios: 'link', android: 'link' },
                  onPress: () => setSheet('partner'),
                } as Choice,
              ]
            : []),
          ...(about.superset_id
            ? [
                {
                  title: 'Remove From Superset',
                  icon: { ios: 'link.badge.plus', android: 'link_off' },
                  onPress: () => {
                    stay();
                    leaveSuperset(db, about.id);
                  },
                } as Choice,
              ]
            : []),
          {
            title: 'Replace Exercise',
            icon: { ios: 'arrow.left.arrow.right', android: 'swap_horiz' },
            onPress: () => replaceExercise(db, workout, about, confirm),
          },
        ]
      : [],
  ];

  const info = infoLine();
  function infoLine(): { kind: string; text: string; badge?: string; more?: { text: string; dim?: boolean; onPress?: () => void } } | null {
    if (empty) return null;
    if (resting) {
      if (!last) return null;
      const { entry, set } = last;
      const record = recordSetId(entry.sets, earlierBest?.get(entry.exercise_id) ?? null, entry.exercise.kind) === set.id;
      return {
        kind: `logged:${set.id}`,
        text: `Logged ${formatSetWithUnit(set, entry.exercise.kind, entry.exercise.unit ?? settings.unit)}`,
        badge: record ? 'PR' : undefined,
        more: { text: 'Edit', onPress: () => openSets(entry.id, set.id) },
      };
    }
    if (now === null) {
      if (!before || !lifted) return null;
      const was = totalsOf(before, before.ended_at ?? 0);
      const gain = totalGain(was, totals, settings.unit);
      if (was.volumeKg === 0) return null;
      return {
        kind: 'end',
        text: `Last time ${wholeWeight(was.volumeKg, settings.unit)} ${settings.unit}`,
        more: gain ? { text: gain.text, dim: !gain.better } : undefined,
      };
    }
    const kind = now.entry.exercise.kind;
    const text = match ? `Last time ${formatSet(match, kind, unit)}` : '';
    // A number half typed isn't one to compare.
    const half =
      typing &&
      (typing.typed.text === '' || (typing.field === 'weight' && (values.weight_kg ?? 0) < 0.6 * (match?.weight_kg ?? 0)));
    const against = timed ? { ...none, seconds: held > (match?.seconds ?? 0) ? held : null } : values;
    const gain = match && !half ? gainOn(match, against, kind, unit) : null;
    if (gain) return { kind: `last:${now.entry.id}`, text, more: { text: gain.text, dim: !gain.better } };
    const target = !timed && !typing ? targets?.get(now.entry.exercise_id) : null;
    const fill = target ? setsToFill(now.entry.sets.map((s) => (s.id === now.set.id ? { ...s, ...own } : s)), target) : [];
    if (target && fill.includes(now.set.id)) {
      return {
        kind: `last:${now.entry.id}`,
        text,
        more: {
          text: `Try ${formatSet(target, kind, unit)}`,
          onPress: async () => {
            Haptics.selectionAsync();
            // Its own first, over what's being changed in it.
            edit({ weight_kg: target.weight_kg, reps: target.reps, seconds: target.seconds });
            await save();
            fillSets(db, fill, target);
          },
        },
      };
    }
    return text ? { kind: `last:${now.entry.id}`, text } : null;
  }

  const more = info?.more && (
    <Text
      maxFontSizeMultiplier={MAX_TEXT_SCALE}
      numberOfLines={1}
      style={[styles.infoText, styles.more, { color: info.more.dim ? paper.dim : c.accent }]}>
      {info.more.text}
    </Text>
  );

  const seconds = mode === 'rest' ? 15 : 5;
  const changed = mode === 'change' ? 'weight' : 'reps';
  const steps =
    mode === 'rest' || mode === 'ready' || mode === 'hold'
      ? {
          less: { title: `−${seconds}`, label: `${seconds} seconds less` },
          more: { title: `+${seconds}`, label: `${seconds} seconds more` },
          by: (d: 1 | -1) => (mode === 'rest' ? rest(d * seconds) : step('time', d)),
        }
      : mode === 'log' || mode === 'change'
        ? {
            less: { icon: MINUS, label: changed === 'weight' ? 'Less weight' : 'One rep less' },
            more: { icon: PLUS, label: changed === 'weight' ? 'More weight' : 'One rep more' },
            by: (d: 1 | -1) => (changed === 'weight' ? change(d) : step('reps', d)),
          }
        : null;

  let middle: ReactNode = null;
  if (mode === 'rest') middle = bpm !== undefined && <Heart bpm={bpm} />;
  else if (mode === 'ready' || mode === 'hold')
    middle = goal != null && <Figure text={formatDuration(goal)} word="goal" size={46} color={paper.ink} />;
  else if (mode === 'change') middle = load !== null && <Side load={load} />;
  else if (mode === 'log')
    middle = hero === 'weight' && <Reps reps={values.reps} word={repsWord(values.reps)} onPress={() => type('reps')} />;
  else if (mode === 'end')
    middle = (
      <Sums
        sums={[
          ...(lifted ? [{ value: totals.minutes, word: 'min' }] : []),
          { value: totals.sets, word: totals.sets === 1 ? 'set' : 'sets' },
        ]}
      />
    );

  const title =
    mode === 'empty'
      ? 'Add Exercises'
      : mode === 'end'
        ? 'Finish Workout'
        : mode === 'rest'
          ? 'Skip Rest'
          : mode === 'ready'
            ? 'Start'
            : mode === 'hold'
              ? 'Stop and Log'
              : logTitle(now!.entry.sets, now!.set, partner);

  const fixed = fixing && workout.exercises.find((e) => e.id === fixing.entryId);

  return (
    <GlidePage
      name="workout"
      ready={size !== null}
      style={[styles.page, { backgroundColor: paper.page }]}
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}>
      <Stack.Screen options={{ headerShown: false }} />
      {size && (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, raise]}>
            <Stage
              showing={showing}
              logged={last && `set:${last.set.id}`}
              fit={fit}
              dark={paper.dark}
              accent={settings.accent}
              page={paper.page}
            />
          </Animated.View>
          <Fall height={rowBottom + GO + (paper.dark ? 140 : 100)} dark={paper.dark} />
          {mode === 'type' && <Fall height={goBottom + PAD + 124} dark={paper.dark} deep />}

          <Area
            mode={mode}
            fit={fit}
            endsAt={workout.rest_ends_at}
            held={held}
            label={
              mode === 'end'
                ? `${shownTotal(totals.volumeKg, settings.unit, totals.minutes)}`
                : hero === 'weight'
                  ? 'Weight'
                  : hero === 'reps'
                    ? 'Reps'
                    : 'Time'
            }
            value={
              hero === 'weight'
                ? spokenWeight(values.weight_kg ?? 0, unit)
                : hero === 'reps'
                  ? `${values.reps ?? 0} ${repsWord(values.reps)}`
                  : ''
            }
            onTap={(onNumber) => {
              if (mode === 'type') close();
              else if (mode === 'ready') type('time');
              else if (hero === 'reps') type('reps');
              else if (mode === 'log') change();
              else if (onNumber) type('weight');
              else close();
            }}
            onStep={(direction) => (hero === 'weight' ? change(direction) : step('reps', direction))}
          />

          <Head
            top={headTop}
            names={about ? partners.map((e) => withoutEquipment(e.exercise.name)) : [workout.name]}
            on={about ? partners.findIndex((e) => e.id === about.id) : 0}
            as={about ? 'lift' : 'name'}
            lead={movingOn ? 'Next:' : undefined}
            onTitle={about ? openAbout : empty ? undefined : () => setSheet('exercises')}
            onMinimize={onMinimize}
            onMore={() => {
              if (doing) close();
              setMenu(true);
            }}
            onDone={mode === 'type' ? close : undefined}
            extra={
              settings.voice_logging && mode !== 'type' ? (
                <VoiceButton
                  paused={voicePause != null}
                  onPress={() => setVoicePause(workout.id, voicePause ? null : 'manual')}
                />
              ) : undefined
            }
          />

          <Swap kind={info?.kind ?? 'none'} style={[styles.info, { top: infoTop - (LINK - LINE) / 2 }]}>
            {info && (
              <View style={styles.line}>
                {info.text !== '' && (
                  <Text
                    maxFontSizeMultiplier={MAX_TEXT_SCALE}
                    numberOfLines={1}
                    style={[styles.infoText, { color: paper.dim }]}>
                    {info.text}
                  </Text>
                )}
                {info.badge && (
                  <Text
                    allowFontScaling={false}
                    style={[styles.badge, { color: c.onAccent, backgroundColor: c.accentFill }]}>
                    {info.badge}
                  </Text>
                )}
                {info.more?.onPress ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={info.more.onPress}
                    style={({ pressed }) => [styles.link, { opacity: pressed ? 0.5 : 1 }]}>
                    {more}
                  </Pressable>
                ) : (
                  more
                )}
              </View>
            )}
          </Swap>

          {mode === 'type' ? (
            <View style={[styles.controls, { bottom: goBottom + GO + 10 }]}>
              <Pad
                kind={typing!.field}
                onKey={press}
                note={
                  typing!.field === 'weight' ? (
                    load !== null && <Loads load={load} />
                  ) : weighed ? (
                    <Text
                      maxFontSizeMultiplier={MAX_TEXT_SCALE}
                      style={[styles.note, { color: paper.ink }]}>
                      {heroText('weight', values, exercise!, unit).figures} {unit}
                    </Text>
                  ) : null
                }
              />
            </View>
          ) : mode === 'empty' ? (
            <View style={[styles.controls, { bottom: rowBottom }]}>
              <Picks workoutId={workout.id} surface={paper.quiet} text={paper.ink} />
            </View>
          ) : (
            <Animated.View
              entering={fadeIn(200)}
              exiting={fadeOut(140)}
              style={[styles.controls, styles.row, { bottom: rowBottom }]}>
              {steps ? <StepButton {...steps.less} onStep={() => steps.by(-1)} /> : <View />}
              <Swap kind={mode === 'hold' ? 'ready' : mode} style={styles.middle}>
                {middle}
              </Swap>
              {steps ? (
                <Glides as="round">
                  <StepButton {...steps.more} onStep={() => steps.by(1)} />
                </Glides>
              ) : (
                <View />
              )}
            </Animated.View>
          )}

          <View style={[styles.controls, { bottom: goBottom }]}>
            <Glides as="go">
              <GoButton title={title} kind={title} hushed={mode === 'rest'} onPress={go} />
            </Glides>
          </View>
          {sheet === null && <UndoAt bottom={rowBottom + GO + 16} />}

          {menu && (
            <Popover
              top={headTop + HEAD}
              onClose={() => setMenu(false)}
              groups={[
                choices.flat(),
                [
                  {
                    title: 'Show as Table',
                    icon: { ios: 'tablecells', android: 'table_rows' },
                    onPress: () => {
                      Haptics.selectionAsync();
                      updateSetting(db, 'workout_view', 'table');
                    },
                  },
                ],
                mode === 'end'
                  ? []
                  : [
                      empty
                        ? { title: 'Discard Workout', icon: { ios: 'trash', android: 'delete' }, onPress: onFinish }
                        : {
                            title: 'Finish Workout',
                            icon: { ios: 'checkmark.circle', android: 'check_circle' },
                            onPress: onFinish,
                          },
                    ],
              ]}
            />
          )}
        </>
      )}

      {fixed && (
        <SetsSheet
          visible={sheet === 'sets'}
          onClose={() => setSheet(null)}
          entry={fixed}
          unit={fixed.exercise.unit ?? settings.unit}
          matches={matchPrevious(fixed.sets, previous?.get(fixed.exercise_id) ?? [])}
          first={fixing.setId}
        />
      )}
      <ExercisesSheet
        visible={sheet === 'exercises' || sheet === 'partner'}
        onClose={() => setSheet(null)}
        onClosed={() => {
          const run = after.current;
          after.current = null;
          run?.();
        }}
        workout={sheet === 'partner' ? { ...workout, exercises: workout.exercises.filter((e) => e.id !== about?.id) } : workout}
        current={sheet === 'partner' ? null : (about?.id ?? null)}
        onChoose={(entry) => {
          Haptics.selectionAsync();
          setSheet(null);
          if (sheet === 'partner') {
            stay();
            createSuperset(db, [about!.id, entry.id]);
          } else if (entry.sets.some((s) => s.completed_at == null)) {
            if (entry.id !== now?.entry.id) {
              // A hold that's left isn't being held.
              if (now) stopStopwatch(now.set.id);
              focusOn(workout.id, entry.id);
            }
          } else {
            after.current = () => openSets(entry.id, null);
          }
        }}
        onAdd={
          sheet === 'partner'
            ? undefined
            : () => {
                after.current = add;
                setSheet(null);
              }
        }
      />
    </GlidePage>
  );
}

const MINUS = { ios: 'minus', android: 'remove' } as const;
const PLUS = { ios: 'plus', android: 'add' } as const;

const shownTotal = (kg: number, unit: Settings['unit'], minutes: number) =>
  kg > 0 ? `${wholeWeight(kg, unit)} ${unit === 'kg' ? 'kilograms' : 'pounds'} lifted` : `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;

type AreaProps = Parameters<typeof NumberArea>[0] & { mode: string; endsAt: number | null; held: number };

/** The number, for a finger and for a screen reader: with a clock running it's the time, and nothing to drag. */
function Area({ mode, endsAt, held, label, value, onTap, onStep, fit }: AreaProps) {
  const left = useSeconds(mode === 'rest' ? endsAt : null, true);
  if (mode === 'empty') return null;
  if (mode === 'rest') return <NumberArea fit={fit} label="Rest" value={`${spokenTime(left)} left`} />;
  if (mode === 'hold') return <NumberArea fit={fit} label={label} value={spokenTime(held)} />;
  if (mode === 'end') return <NumberArea fit={fit} label={label} value="" />;
  if (mode === 'ready') return <NumberArea fit={fit} label={label} value="" onTap={onTap} />;
  return <NumberArea fit={fit} label={label} value={value} onTap={onTap} onStep={mode === 'type' ? undefined : onStep} />;
}

/** The plates over the keys, on one line: see `platesText`. */
function Loads({ load }: { load: string }) {
  const paper = usePaper();
  return (
    <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[styles.note, { color: paper.ink }]}>
      {load || 'Empty bar'}
      {load !== '' && <Text style={[styles.each, { color: paper.dim }]}>{'  each side'}</Text>}
    </Text>
  );
}

/** The stage falls away into the page under the controls, and all of it under the keys. */
function Fall({ height, dark, deep }: { height: number; dark: boolean; deep?: boolean }) {
  const page = dark ? '0, 0, 0' : '242, 242, 247';
  const stops = deep
    ? `rgba(${page}, 0), rgba(${page}, 0.88) 14%, rgb(${page}) 26%`
    : dark
      ? `rgba(${page}, 0), rgba(${page}, 0.66) 30%, rgb(${page}) 66%`
      : `rgba(${page}, 0), rgba(${page}, 0.4) 26%, rgba(${page}, 0.86) 48%, rgb(${page}) 76%`;
  return (
    <Animated.View
      pointerEvents="none"
      entering={deep ? fadeIn(300) : undefined}
      exiting={deep ? fadeOut(240) : undefined}
      style={[styles.fall, { height, experimental_backgroundImage: `linear-gradient(${stops})` }]}
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, overflow: 'hidden' },
  info: { position: 'absolute', left: 20, right: 20, height: LINK },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  infoText: { fontSize: 17, letterSpacing: -0.2, fontVariant: ['tabular-nums'], flexShrink: 1 },
  more: { fontWeight: '600' },
  link: { height: LINK, justifyContent: 'center', paddingHorizontal: 12, marginHorizontal: -12 },
  badge: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    overflow: 'hidden',
  },
  controls: { position: 'absolute', left: 20, right: 20 },
  row: { height: GO, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  middle: { flex: 1, height: GO },
  note: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  each: { fontWeight: '400' },
  fall: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
