import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Keyboard } from 'react-native';

import { useDraft } from '@/components/one/use-draft';
import { useTouched } from '@/components/one/use-touched';
import { fillSets } from '@/db/recommend';
import type { Settings } from '@/db/settings';
import type { SetValues, WorkoutSet } from '@/db/types';
import {
  adjustRest,
  changeSet,
  deleteSet,
  endRest,
  logSpokenSet,
  matchPrevious,
  restoreSet,
  uncompleteSet,
  type WorkoutDetail,
} from '@/db/workouts';
import { entryText, pressKey, startEntry, type Entry as Typed, type FieldKind, type Key } from '@/lib/keypad';
import { withoutEquipment } from '@/lib/labels';
import { setAfter, type Now } from '@/lib/one/now';
import { filledFrom, typedText, typedValue } from '@/lib/one/values';
import { setTitle, spokenTime, spokenValues } from '@/lib/one/words';
import { isOlympic } from '@/lib/plates';
import { OLYMPIC_BAR, setsToFill, type Suggestion } from '@/lib/progression';
import { cancelRestAlert, scheduleRestAlert } from '@/lib/rest-alert';
import { restAfter } from '@/lib/rest-after';
import { formatSet, hasValues, setFields } from '@/lib/set-format';
import { ticked } from '@/lib/set-log';
import { startStopwatch, stopStopwatch, useRunning } from '@/lib/stopwatch';
import { withChange } from '@/lib/table/draft';
import { findSet, tableNow } from '@/lib/table/hand';
import { column, firstBlank, isAhead, nextCell } from '@/lib/table/typing';
import { platesText, stepBy, stepOf, valuesOf } from '@/lib/table/words';
import { offerUndo } from '@/lib/undo';
import { formatDuration, toDisplayWeight } from '@/lib/units';
import { lastChecked } from '@/lib/voice-set';
import { focusOn, useWorkoutFocus } from '@/lib/workout-focus';

/**
 * What the page is doing. `idle` is a finished workout, which is only read till a number in it is typed; `ready` and
 * `hold` are a timed set before and while it's counted.
 */
export type Mode = 'empty' | 'idle' | 'log' | 'ready' | 'hold' | 'rest' | 'type' | 'end';

/** The number the keys are typing: `was` is what the set held of its own before. */
type Edit = { setId: string; field: FieldKind; entry: Typed; was: number | null };

/** The line over the button. */
export type Corner =
  | { kind: 'goal'; text: string }
  | { kind: 'plates'; text: string }
  | { kind: 'try'; text: string; why: string; take: () => void };

const none: SetValues = { weight_kg: null, reps: null, seconds: null };

/** The plates wait for this long a pause in the typing. */
const SETTLES = 260;
/** − and + change a rest by this many seconds. */
export const REST_STEP = 15;
/** A held time with none set is held for as long as it takes, against this. */
const HELD = 60;

type Props = {
  workout: WorkoutDetail;
  settings: Settings;
  previous: Map<string, WorkoutSet[]> | undefined;
  targets: Map<string, Suggestion | null> | undefined;
  live: boolean;
  onFinish: () => void;
  onAdd: () => void;
};

/** The table's workout: the set in hand, what's being done with it, and everything a finger can do. */
export function useTable({ workout, settings, previous, targets, live, onFinish, onAdd }: Props) {
  const db = useSQLiteContext();
  const focus = useWorkoutFocus(workout.id);
  const running = useRunning();
  const { drawn: edit, latest, set: setEdit, drop } = useTouched<Edit>();
  /** Keys pressed for another set's number before that set was in hand. */
  const early = useRef<Key[]>([]);
  /** The sets whose weight has been typed: their plates are said till they're logged. */
  const [loads, setLoads] = useState<Record<string, true>>({});
  /** The set the button was pressed for, till it's stored: a hold that's over stays as it was. */
  const [putting, setPutting] = useState<{ setId: string; held: number | null; since: number | null } | null>(null);
  /** How many sets have been logged of each exercise since the page opened. */
  const [reps, setReps] = useState<Record<string, number>>({});

  // ---- Whose turn it is

  const timing = live && running && findSet(workout, running.setId) ? running : null;
  const now = live ? tableNow(workout, focus, timing?.setId ?? null) : null;
  const last = live ? lastChecked(workout) : null;
  const edited = edit && findSet(workout, edit.setId);
  const put = putting && findSet(workout, putting.setId);
  const stored = !put || put.set.completed_at != null;
  if (putting && stored) setPutting(null);
  if (edit && !edited) drop();
  const hand: Now | null = edited ?? (stored ? null : put) ?? now;

  // A set that's been checked, here or by voice, a watch or its row, is heard of when it comes back from the database.
  const doneAt = last?.set.completed_at ?? 0;
  const [heard, setHeard] = useState(doneAt);
  if (heard !== doneAt) {
    setHeard(doneAt);
    if (last && doneAt > heard) {
      setReps({ ...reps, [last.entry.id]: (reps[last.entry.id] ?? 0) + 1 });
      if (edit?.setId === last.set.id) drop();
    }
  }

  // ---- The set in hand

  const { patch, newest, edit: change, save } = useDraft(hand?.set ?? null);
  const matchOf = ({ entry, set }: Now) => matchPrevious(entry.sets, previous?.get(entry.exercise_id) ?? []).get(set.id);
  const match = hand ? matchOf(hand) : undefined;
  const exercise = hand?.entry.exercise;
  const unit = exercise?.unit ?? settings.unit;
  const own: SetValues = hand ? valuesOf(hand.set, patch, undefined) : none;
  const values = filledFrom(own, match);
  const typing = edit && edited ? { field: edit.field, entry: edit.entry } : null;
  const sets = hand ? withChange(hand.entry.sets, hand.set.id, patch, typing && !typing.entry.fresh ? column[typing.field] : null) : [];
  const timed = exercise?.kind === 'duration';
  const weighed = exercise !== undefined && setFields(exercise, [...sets, values]).includes('weight');
  /** What − and + change: the number that's typed, else what's most often other than planned. */
  const chosen: FieldKind = typing?.field ?? (timed ? 'time' : 'reps');
  /** Where Next goes. */
  const onto = edit && edited ? nextCell(edited.entry.exercise, sets, edit, live) : null;

  const empty = workout.exercises.length === 0;
  const resting = live && now !== null && workout.rest_ends_at != null;
  const counted = timing !== null && timing.setId === hand?.set.id;
  const holding = counted || (!stored && putting?.since != null);
  const mode: Mode = empty
    ? 'empty'
    : typing
      ? 'type'
      : !live
        ? 'idle'
        : hand === null
          ? 'end'
          : resting && stored && !counted
            ? 'rest'
            : holding
              ? 'hold'
              : timed
                ? 'ready'
                : 'log';
  /** When the count of the set being timed started, and what it had come to once it was stopped. */
  const since = mode !== 'hold' ? null : stored ? (timing?.startedAt ?? null) : putting!.since;
  const over = mode === 'hold' && !stored ? putting!.held : null;
  const goal = values.seconds;
  /** It's typed for the record or for later, so the button only puts the keys away. */
  const only = mode === 'type' && hand !== null && (hand.set.completed_at != null || isAhead(sets, hand.set.id));

  // ---- What's said over the button

  const weight = toDisplayWeight(Math.abs(values.weight_kg ?? 0), unit);
  // While a weight's being typed its plates wait for it, and it's never less than the bar.
  const load = useSettled(weight, typing?.field === 'weight', exercise !== undefined && isOlympic(exercise) ? OLYMPIC_BAR[unit] : 0);
  // What's lifted next is said while resting only if it isn't what was just lifted.
  const loadOf = ({ entry }: Now, shown: number) => platesText(entry.exercise, shown, entry.exercise.unit ?? settings.unit);
  const loadWas =
    last && loadOf(last, toDisplayWeight(last.set.weight_kg ?? 0, last.entry.exercise.unit ?? settings.unit));
  const target = (mode === 'log' || mode === 'ready') && hand?.set.tag !== 'warmup' ? targets?.get(hand!.entry.exercise_id) : null;
  const fill = target ? setsToFill(sets, target) : [];
  const corner = cornerLine();
  function cornerLine(): Corner | null {
    if (!hand || !exercise) return null;
    if (mode === 'hold') return goal == null ? null : { kind: 'goal', text: formatDuration(goal) };
    const plates = loadOf(hand, load);
    const told =
      mode === 'rest'
        ? last !== null && plates !== loadWas
        : weighed && (typing ? typing.field === 'weight' : mode === 'log' && loads[hand.set.id]);
    if (told && plates !== null) return { kind: 'plates', text: plates };
    if (!target || !fill.includes(hand.set.id)) return null;
    return {
      kind: 'try',
      text: `Try ${formatSet(target, exercise.kind, unit)}`,
      why: target.why,
      take: async () => {
        Haptics.selectionAsync();
        // Its own first, over what's being changed in it.
        change({ weight_kg: target.weight_kg, reps: target.reps, seconds: target.seconds });
        await save();
        fillSets(db, fill, target);
      },
    };
  }

  // ---- What a finger does

  const say = (text: string) => AccessibilityInfo.announceForAccessibility(text);

  /** A set and its exercise, with what's being changed in the set in hand and what that carries down. */
  const find = (setId: string, changed = newest()): Now | null => {
    const found = findSet(workout, setId);
    if (!found || !hand || found.entry.id !== hand.entry.id) return found;
    const set = withChange(hand.entry.sets, hand.set.id, changed).find((s) => s.id === setId);
    return { entry: found.entry, set: set ?? found.set };
  };

  /** What's being changed once the typing is done with: nothing typed is what it was. */
  const settle = (): Partial<SetValues> => {
    const at = latest();
    if (at?.setId !== hand?.set.id || at?.entry.text !== '') return newest();
    const back = { [column[at.field]]: at.was };
    change(back, true);
    return { ...newest(), ...back };
  };

  const finish = () => {
    if (!edit) return;
    settle();
    save();
    setEdit(null);
  };

  const type = (setId: string, field: FieldKind) => {
    if (mode === 'hold') return;
    const at = find(setId, settle());
    if (!at) return;
    Haptics.selectionAsync();
    Keyboard.dismiss();
    if (at.set.id !== hand?.set.id) save();
    const { exercise } = at.entry;
    const shown = typedText(field, filledFrom(at.set, matchOf(at)), exercise.unit ?? settings.unit, exercise);
    if (field === 'weight') setLoads({ ...loads, [at.set.id]: true });
    setEdit({ setId: at.set.id, field, entry: startEntry(field, shown), was: at.set[column[field]] });
  };

  const press = (key: Key) => {
    const at = latest();
    if (!at || !exercise) return;
    if (at.setId !== edit?.setId) {
      early.current.push(key);
      return;
    }
    const entry = pressKey(at.field, at.entry, key);
    setEdit({ ...at, entry });
    change(typedValue(at.field, entryText(at.field, entry.text), unit, exercise), true);
  };
  const catchUp = useEffectEvent(() => early.current.splice(0).forEach(press));
  const typedSet = edit?.setId;
  useEffect(() => catchUp(), [typedSet]);

  const next = () => {
    const at = latest();
    const to = at && edited && nextCell(edited.entry.exercise, sets, at, live);
    if (to) type(to.setId, to.field);
  };

  const step = (direction: 1 | -1) => {
    if (!hand || !exercise) return;
    if (mode === 'rest') return rest(direction * REST_STEP);
    const from = valuesOf(hand.set, newest(), match);
    const changed = stepBy(chosen, from, direction, unit, exercise);
    if (!changed) return;
    Haptics.selectionAsync();
    change(changed);
    // What's typed next takes the place of it.
    const at = latest();
    if (at && at.setId === edit?.setId && at.field === chosen) {
      setEdit({ ...at, entry: startEntry(chosen, typedText(chosen, { ...from, ...changed }, unit, exercise)) });
    }
  };

  const rest = async (delta: number) => {
    Haptics.selectionAsync();
    const endsAt = await adjustRest(db, workout.id, delta);
    if (endsAt != null) scheduleRestAlert(endsAt);
    else cancelRestAlert();
  };

  const log = async (at: Now, measured: Partial<SetValues> = {}, count: number | null = null) => {
    const { entry, set } = at;
    const { kind } = entry.exercise;
    const changed = settle();
    const mine = set.id === hand?.set.id;
    const fill = filledFrom(none, matchOf(at));
    const would = filledFrom({ ...valuesOf(set, mine ? changed : {}, undefined), ...measured }, fill);
    if (!hasValues(would, kind)) {
      // Nothing to log yet. The keys start at the first number that's missing, and once they're up go to the one it needs.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const needed: FieldKind = kind === 'duration' ? 'time' : 'reps';
      type(set.id, (edit?.setId === set.id ? null : firstBlank(entry.exercise, entry.sets, would)) ?? needed);
      return;
    }
    ticked();
    Keyboard.dismiss();
    setEdit(null);
    if (mine) setPutting({ setId: set.id, held: measured.seconds ?? null, since: count });
    // There's nothing to rest for after the last.
    const restSeconds = setAfter(workout, at) ? restAfter(workout, entry, settings.default_rest_seconds) : 0;
    say(`${setTitle(entry.sets, set)} logged.${restSeconds > 0 ? ` Rest ${spokenTime(restSeconds)}.` : ''}`);
    try {
      await save();
      const { restEndsAt } = await logSpokenSet(db, { workoutId: workout.id, setId: set.id, values: measured, fill, kind, restSeconds });
      if (restEndsAt != null) scheduleRestAlert(restEndsAt);
    } catch (error) {
      setPutting(null);
      throw error;
    }
  };

  const skip = () => {
    cancelRestAlert();
    endRest(db, workout.id);
  };

  const start = (at: Now) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const { set } = find(at.set.id, settle()) ?? at;
    finish();
    save();
    if (resting) skip();
    startStopwatch(set.id, filledFrom(set, matchOf(at)).seconds, at.entry.exercise.name);
  };

  /** Stops the count and logs what it came to. Under a second is a slip, and it waits to be started again. */
  const stop = (at: Now) => {
    const count = timing?.startedAt ?? null;
    const seconds = stopStopwatch(at.set.id);
    if (seconds != null) log(at, { seconds }, count);
  };

  /** The main button. */
  const go = () => {
    if (!stored) return;
    if (mode === 'empty') return onAdd();
    if (mode === 'end') return onFinish();
    if (!hand || mode === 'idle') return;
    if (mode === 'rest') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      return skip();
    }
    if (mode === 'hold') return stop(hand);
    if (only) {
      Haptics.selectionAsync();
      return finish();
    }
    if (timed) return start(hand);
    log(hand);
  };

  const check = async (setId: string) => {
    const at = find(setId);
    if (!at || !stored) return;
    if (at.set.id === timing?.setId) return stop(at);
    if (at.set.completed_at == null) return log(at);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    finish();
    // Taken back, it's the one to do.
    focusOn(workout.id, at.entry.id);
    if (await uncompleteSet(db, at.set.id)) cancelRestAlert();
  };

  /** The play beside a timed set, and the stop in its place while it's counted. */
  const time = (setId: string) => {
    const at = find(setId);
    if (!at || !stored) return;
    if (setId === timing?.setId) stop(at);
    else start(at);
  };

  /** Takes last time's numbers. */
  const take = async (setId: string) => {
    const at = find(setId);
    const from = at && matchOf(at);
    if (!from) return;
    // It writes over what's typed, so it's felt.
    Haptics.selectionAsync();
    const all = { weight_kg: from.weight_kg, reps: from.reps, seconds: from.seconds };
    if (at.set.id === edit?.setId) setEdit(null);
    if (at.set.id !== hand?.set.id) return changeSet(db, at.set.id, all, valuesOf(at.set, {}, undefined));
    change(all);
    await save();
  };

  /** Gone at once, with a few seconds to take it back. */
  const remove = (setId: string) => {
    stopStopwatch(setId);
    if (setId === edit?.setId) setEdit(null);
    deleteSet(db, setId);
    offerUndo(() => restoreSet(db, setId));
  };

  // Android's back leaves the keys before it leaves the page.
  const leave = useEffectEvent(finish);
  const open = typing !== null;
  useEffect(() => {
    if (!open) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => back.remove();
  }, [open]);

  // What comes up next is said, for a page that changes by itself.
  const scene = mode === 'type' || mode === 'log' || mode === 'ready' || mode === 'hold' ? hand!.set.id : mode;
  const sayNext = useEffectEvent(() => {
    if (mode === 'end') say('All sets done.');
    else if (hand && exercise && !typing && live && mode !== 'rest') {
      say(`${withoutEquipment(exercise.name)}. ${setTitle(hand.entry.sets, hand.set)}. ${spokenValues(values, exercise.kind, unit)}.`);
    }
  });
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else sayNext();
  }, [scene]);

  return {
    mode,
    hand,
    sets,
    values,
    unit,
    typing,
    only,
    /** Whether Next stays in the set or goes on to another; null when there's no more to type. */
    onto: onto && (onto.setId === edit?.setId ? 'number' : 'set'),
    chosen,
    by: exercise ? stepOf(chosen, exercise, unit) : 1,
    corner,
    reps,
    counting: since,
    hold: mode === 'hold' && since !== null ? { startedAt: since, goal: goal ?? HELD, over } : null,
    /** A rest that's running, with the keys up too. */
    rest: resting && (mode === 'rest' || mode === 'type') ? { endsAt: workout.rest_ends_at!, total: workout.rest_seconds ?? 1 } : null,
    does: { finish, type, press, next, step, go, check, time, take, remove },
  };
}

export type Table = ReturnType<typeof useTable>;

/** A number as it was till it's been left alone for a moment, while it's being typed. */
function useSettled(value: number, typing: boolean, least: number): number {
  const [settled, setSettled] = useState(value);
  if (!typing && settled !== value) setSettled(value);
  useEffect(() => {
    if (!typing || value < least) return;
    const timer = setTimeout(() => setSettled(value), SETTLES);
    return () => clearTimeout(timer);
  }, [value, typing, least]);
  return typing ? settled : value;
}
