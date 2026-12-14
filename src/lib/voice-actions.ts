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

import { restAfter } from './rest-after';
import { cancelRestAlert, scheduleRestAlert } from './rest-alert';
import { formatSetWithUnit } from './set-format';
import { formatDuration, toDisplayWeight } from './units';
import type { SpokenSet, VoiceCommand } from './voice-command';
import { type Focus, lastChecked, nextEntry, spokenValues, voiceEntry, voiceSet } from './voice-set';

/** What a command did, as the Undo pill shows it and as it's said aloud, and how to take it back. */
export type Done = { label: string; speech: string; undo: () => Promise<void> };

type Context = { settings: Settings };
type Entry = WorkoutDetail['exercises'][number];

/** The exercise "Next exercise" or "Add" moved to, in the workout it was said in. */
let focus: (Focus & { workoutId: string }) | null = null;
const focusIn = (workoutId: string) => (focus?.workoutId === workoutId ? focus : null);

/** Does what a command heard in a running workout says, as a hand would; null when there's nothing it can do. */
export async function runVoiceCommand(
  db: Db,
  workoutId: string,
  command: Exclude<VoiceCommand, { type: 'undo' | 'finish' }>,
  context: Context,
): Promise<Done | null> {
  const workout = await getWorkoutDetail(db, workoutId);
  if (!workout || workout.ended_at != null) return null;
  const done = await run(db, workout, command, context);
  if (!done) return null;
  return {
    label: done.label,
    speech: done.speech,
    undo: async () => {
      await done.undo();
      await alertRest((await getRest(db, workoutId)).ends_at);
    },
  };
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
      const found = voiceSet(workout, focusIn(workout.id));
      if (!found) return null;
      const values = command.set ? spokenValues(command.set, found.entry.exercise, unitOf(found.entry)) : {};
      if (!values) return null;
      // Past the exercise's sets, one more, as Add Set makes it.
      const addedId = found.set ? null : await addSet(db, found.entry.id);
      const { entry, set } = addedId ? await readSet(db, workout.id, addedId) : (found as { entry: Entry; set: WorkoutSet });
      const previous = await getPreviousSets(db, entry.exercise_id, workout.id);
      const last = matchPrevious(entry.sets, previous).get(set.id);
      const fill = { weight_kg: last?.weight_kg ?? null, reps: last?.reps ?? null, seconds: last?.seconds ?? null };
      const log = await logSpokenSet(db, {
        workoutId: workout.id,
        setId: set.id,
        values,
        fill,
        kind: entry.exercise.kind,
        restSeconds: restAfter(workout, entry, settings.default_rest_seconds),
      });
      if (!log.checked && Object.keys(values).length === 0) {
        if (addedId) await deleteSet(db, addedId);
        return null;
      }
      if (command.rpe != null) await updateSet(db, set.id, { rpe: command.rpe });
      if (log.restEndsAt != null) await scheduleRestAlert(log.restEndsAt);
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
      const found = voiceSet(workout, focusIn(workout.id));
      if (!found) return null;
      const values = command.set ? spokenValues(command.set, found.entry.exercise, unitOf(found.entry)) : {};
      if (!values) return null;
      const id = await addSet(db, found.entry.id);
      if (Object.keys(values).length > 0) await updateSet(db, id, values);
      const { entry, set } = await readSet(db, workout.id, id);
      return {
        label: `Added ${label(entry, set)}`,
        speech: `Added ${speech(entry, set, command.set)}`,
        undo: () => deleteSet(db, id),
      };
    }

    case 'add-exercise': {
      const exercise = await findSpokenExercise(db, command.name);
      if (!exercise) return null;
      await addExercisesToWorkout(db, workout.id, [exercise.id]);
      const added = (await getWorkoutDetail(db, workout.id))?.exercises.at(-1);
      if (!added) return null;
      const before = focus;
      focus = { workoutId: workout.id, entryId: added.id, at: Date.now() };
      return {
        label: `Added ${exercise.name}`,
        speech: `Added ${spokenName(exercise.name)}`,
        undo: async () => {
          focus = before;
          await removeWorkoutExercise(db, added.id);
        },
      };
    }

    case 'change': {
      const last = lastChecked(workout);
      if (!last) return null;
      const values = command.set ? spokenValues(command.set, last.entry.exercise, unitOf(last.entry)) : {};
      if (!values) return null;
      const patch = { ...values, ...(command.rpe != null && { rpe: command.rpe }) };
      if (Object.keys(patch).length === 0) return null;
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
      const current = voiceEntry(workout, focusIn(workout.id));
      const next = current && nextEntry(workout, current);
      if (!next) return null;
      const before = focus;
      focus = { workoutId: workout.id, entryId: next.id, at: Date.now() };
      return {
        label: next.exercise.name,
        speech: spokenName(next.exercise.name),
        undo: async () => {
          focus = before;
        },
      };
    }

    case 'remove-set': {
      const set = voiceEntry(workout, focusIn(workout.id))?.sets.at(-1);
      if (!set) return null;
      await deleteSet(db, set.id);
      return { label: 'Removed Set', speech: 'Removed set', undo: () => restoreSet(db, set.id) };
    }

    case 'skip-rest': {
      const before = await getRest(db, workout.id);
      if (before.ends_at == null || before.ends_at <= Date.now()) return null;
      await endRest(db, workout.id);
      await cancelRestAlert();
      return {
        label: 'Rest Skipped',
        speech: 'Rest skipped',
        undo: () => restoreRest(db, workout.id, before).then(() => {}),
      };
    }

    case 'rest': {
      const before = await getRest(db, workout.id);
      await scheduleRestAlert(await startRest(db, workout.id, command.seconds));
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
  const reps = `${set.reps ?? 0}`;
  if (!set.weight_kg) return `${reps} reps`;
  const shown = saidUnit ?? unit;
  const weight = toDisplayWeight(Math.abs(set.weight_kg), shown);
  const unitWord = saidUnit && saidUnit !== unit ? (saidUnit === 'kg' ? ' kilos' : ' pounds') : '';
  return `${set.weight_kg < 0 ? 'minus ' : ''}${weight}${unitWord} by ${reps}`;
}

/** 45 → "45 seconds", 120 → "2 minutes", 90 → "1 minute 30". */
export function spokenTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest} seconds`;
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

/** The rest alert follows the timer. */
async function alertRest(endsAt: number | null) {
  if (endsAt != null && endsAt > Date.now()) await scheduleRestAlert(endsAt);
  else await cancelRestAlert();
}
