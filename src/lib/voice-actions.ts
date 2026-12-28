import { findSpokenExercise } from '@/db/exercises';
import type { Settings } from '@/db/settings';
import type { Db, ExerciseKind, SetValues, Unit, WorkoutSet } from '@/db/types';
import {
  addExercisesToWorkout,
  addSet,
  deleteSet,
  endRest,
  getPreviousSets,
  getRest,
  getWorkoutDetail,
  logSpokenSet,
  matchPrevious,
  removeWorkoutExercise,
  restoreRest,
  restoreSet,
  startRest,
  unlogSpokenSet,
  updateSet,
  type WorkoutDetail,
} from '@/db/workouts';

import { saveDraft } from './one/drafts';
import { restOnceLogged } from './rest-after';
import { formatSetWithUnit, repsWord } from './set-format';
import { stopStopwatch } from './stopwatch';
import { formatDuration, toDisplayWeight } from './units';
import type { SpokenSet, VoiceCommand } from './voice-command';
import { lastChecked, nextEntry, spokenValues, voiceEntry, voiceSet } from './voice-set';
import { focusOn, workoutFocus } from './workout-focus';

/** What a command did, as the Undo pill shows it and as it's said aloud, and how to take it back. */
export type Done = { label: string; speech: string; undo: () => Promise<void> };

type Context = { settings: Settings };
type Entry = WorkoutDetail['exercises'][number];

/** Does what a command heard in a running workout says, as a hand would; null when there's nothing it can do. */
export async function runVoiceCommand(
  db: Db,
  workoutId: string,
  command: Exclude<VoiceCommand, { type: 'undo' | 'finish' }>,
  context: Context,
): Promise<Done | null> {
  const workout = await getWorkoutDetail(db, workoutId);
  return !workout || workout.ended_at != null ? null : run(db, workout, command, context);
}

async function run(
  db: Db,
  workout: WorkoutDetail,
  command: Parameters<typeof runVoiceCommand>[2],
  { settings }: Context,
): Promise<Done | null> {
  const unitOf = (entry: Entry) => entry.exercise.unit ?? settings.unit;
  const label = (entry: Entry, values: SetValues) => formatSetWithUnit(values, entry.exercise.kind, unitOf(entry));
  const speech = (entry: Entry, values: SetValues, said?: SpokenSet | null) =>
    spokenSet(values, entry.exercise.kind, unitOf(entry), said?.weight != null ? said.unit : null);

  switch (command.type) {
    case 'log': {
      const found = voiceSet(workout, workoutFocus(workout.id));
      if (!found) return null;
      const values = command.set ? spokenValues(command.set, found.entry.exercise, unitOf(found.entry)) : {};
      if (!values) return null;
      // A hold that's being counted is over with this, and is as long as it was held unless a time is said.
      if (found.set && found.entry.exercise.kind === 'duration' && values.seconds === undefined) {
        const held = stopStopwatch(found.set.id);
        if (held !== null) values.seconds = held;
      }
      // What's being changed in it on the page is what it's logged with, but for what's said in its place.
      if (found.set) await saveDraft(found.set.id, values);
      // Past the exercise's sets, one more, as Add Set makes it.
      const addedId = found.set ? null : await addSet(db, found.entry.id);
      const { entry, set } = await readSet(db, workout.id, addedId ?? found.set!.id);
      const previous = await getPreviousSets(db, entry.exercise_id, workout.id);
      const last = matchPrevious(entry.sets, previous).get(set.id);
      const fill = { weight_kg: last?.weight_kg ?? null, reps: last?.reps ?? null, seconds: last?.seconds ?? null };
      const log = await logSpokenSet(db, {
        workoutId: workout.id,
        setId: set.id,
        values,
        fill,
        kind: entry.exercise.kind,
        restSeconds: restOnceLogged(workout, { entry, set }, settings.default_rest_seconds),
      });
      if (!log.checked && Object.keys(values).length === 0) {
        if (addedId) await deleteSet(db, addedId);
        return null;
      }
      if (command.rpe != null) await updateSet(db, set.id, { rpe: command.rpe });
      const logged = {
        weight_kg: values.weight_kg ?? set.weight_kg ?? fill.weight_kg,
        reps: values.reps ?? set.reps ?? fill.reps,
        seconds: values.seconds ?? set.seconds ?? fill.seconds,
      };
      return {
        label: label(entry, logged),
        speech: speech(entry, logged, command.set),
        undo: async () => {
          await unlogSpokenSet(db, log);
          if (command.rpe != null) await updateSet(db, set.id, { rpe: set.rpe });
          if (addedId) await deleteSet(db, addedId);
        },
      };
    }

    case 'add-set': {
      const found = voiceSet(workout, workoutFocus(workout.id));
      if (!found) return null;
      const values = command.set ? spokenValues(command.set, found.entry.exercise, unitOf(found.entry)) : {};
      if (!values) return null;
      const { count = 1 } = command;
      const ids: string[] = [];
      for (let i = 0; i < count; i++) {
        const id = await addSet(db, found.entry.id);
        if (Object.keys(values).length > 0) await updateSet(db, id, values);
        ids.push(id);
      }
      const { entry, set } = await readSet(db, workout.id, ids[0]);
      return {
        label: count > 1 ? `Added ${count} Sets` : `Added ${label(entry, set)}`,
        speech: count > 1 ? `Added ${count} sets` : `Added ${speech(entry, set, command.set)}`,
        undo: async () => {
          for (const id of ids) await deleteSet(db, id);
        },
      };
    }

    case 'add-exercise': {
      const exercise = await findSpokenExercise(db, command.name);
      if (!exercise) return null;
      await addExercisesToWorkout(db, workout.id, [exercise.id]);
      const added = (await getWorkoutDetail(db, workout.id))?.exercises.at(-1);
      if (!added) return null;
      const moveBack = focusOn(workout.id, added.id);
      return {
        label: `Added ${exercise.name}`,
        speech: `Added ${spokenName(exercise.name)}`,
        undo: async () => {
          moveBack();
          await removeWorkoutExercise(db, added.id);
        },
      };
    }

    case 'change': {
      const checked = lastChecked(workout);
      if (!checked) return null;
      const values = command.set ? spokenValues(command.set, checked.entry.exercise, unitOf(checked.entry)) : {};
      if (!values) return null;
      const patch = { ...values, ...(command.rpe != null && { rpe: command.rpe }) };
      if (Object.keys(patch).length === 0) return null;
      // What's being typed in it goes in first, and gives way to what's said.
      await saveDraft(checked.set.id, values);
      const last = await readSet(db, workout.id, checked.set.id);
      const before = Object.fromEntries(Object.keys(patch).map((key) => [key, last.set[key as keyof typeof patch]]));
      await updateSet(db, last.set.id, patch);
      const changed = { ...last.set, ...values };
      const rpe = command.rpe != null ? `RPE ${command.rpe}` : null;
      const changedSet = Object.keys(values).length > 0;
      return {
        label: changedSet ? [label(last.entry, changed), rpe].filter(Boolean).join(' · ') : rpe!,
        speech: changedSet ? [speech(last.entry, changed, command.set), rpe].filter(Boolean).join(', ') : rpe!,
        undo: () => updateSet(db, last.set.id, before),
      };
    }

    case 'next-exercise': {
      const current = voiceEntry(workout, workoutFocus(workout.id));
      const next = current && nextEntry(workout, current);
      if (!next) return null;
      const moveBack = focusOn(workout.id, next.id);
      return {
        label: next.exercise.name,
        speech: spokenName(next.exercise.name),
        undo: async () => moveBack(),
      };
    }

    case 'remove-set': {
      const set = voiceEntry(workout, workoutFocus(workout.id))?.sets.at(-1);
      if (!set) return null;
      await deleteSet(db, set.id);
      return { label: 'Removed Set', speech: 'Removed set', undo: () => restoreSet(db, set.id) };
    }

    case 'skip-rest': {
      const before = await getRest(db, workout.id);
      if (before.ends_at == null || before.ends_at <= Date.now()) return null;
      await endRest(db, workout.id);
      return {
        label: 'Rest Skipped',
        speech: 'Rest skipped',
        undo: () => restoreRest(db, workout.id, before).then(() => {}),
      };
    }

    case 'rest': {
      const before = await getRest(db, workout.id);
      await startRest(db, workout.id, command.seconds);
      return {
        label: `Rest ${formatDuration(command.seconds)}`,
        speech: `Rest ${spokenTime(command.seconds)}`,
        undo: () => restoreRest(db, workout.id, before).then(() => {}),
      };
    }
  }
}

/**
 * A set as it's said back, short: "85 by 8", "12 reps", "45 seconds". The unit only where one other than the
 * exercise's own was said: "185 pounds by 5".
 */
export function spokenSet(set: SetValues, kind: ExerciseKind, unit: Unit, saidUnit: Unit | null): string {
  if (kind === 'duration') return set.seconds != null ? spokenTime(set.seconds) : '';
  const reps = set.reps ?? 0;
  if (!set.weight_kg) return `${reps} ${repsWord(reps)}`;
  const shown = saidUnit ?? unit;
  const weight = toDisplayWeight(Math.abs(set.weight_kg), shown);
  const unitWord = saidUnit && saidUnit !== unit ? (saidUnit === 'kg' ? ' kilos' : ' pounds') : '';
  return `${set.weight_kg < 0 ? 'minus ' : ''}${weight}${unitWord} by ${reps}`;
}

/** 45 → "45 seconds", 120 → "2 minutes", 90 → "1 minute 30". */
export function spokenTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest} ${rest === 1 ? 'second' : 'seconds'}`;
  const said = `${minutes} minute${minutes > 1 ? 's' : ''}`;
  return rest === 0 ? said : `${said} ${rest}`;
}

/** "Bench Press (Barbell)" said as "Bench Press, Barbell". */
const spokenName = (name: string) => name.replace(/\s*\(([^)]*)\)/g, ', $1');

/** A set as the workout holds it now, with its exercise. */
async function readSet(db: Db, workoutId: string, setId: string): Promise<{ entry: Entry; set: WorkoutSet }> {
  const workout = await getWorkoutDetail(db, workoutId);
  for (const entry of workout?.exercises ?? []) {
    const set = entry.sets.find((s) => s.id === setId);
    if (set) return { entry, set };
  }
  throw new Error('Set not found');
}
