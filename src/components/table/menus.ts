import * as Haptics from 'expo-haptics';

import type { useConfirm } from '@/components/confirm';
import { unitAction } from '@/components/unit-action';
import { updateExercise } from '@/db/exercises';
import { updateSetting, type Settings } from '@/db/settings';
import type { Db, SetTag, WorkoutSet } from '@/db/types';
import {
  addWarmupSets,
  createSuperset,
  leaveSuperset,
  matchPrevious,
  moveWorkoutExercise,
  removeWorkoutExercise,
  updateSet,
  updateWorkoutExercise,
  type WorkoutDetail,
} from '@/db/workouts';
import { warmupSets } from '@/lib/plates';
import { openHowTo, replaceExercise } from '@/lib/set-log';
import { setFields, tagTitles } from '@/lib/set-format';
import { focusOn } from '@/lib/workout-focus';

import type { Choice } from './popover';

type Entry = WorkoutDetail['exercises'][number];
type Choices = (Choice | null | false)[];

type About = {
  db: Db;
  workout: WorkoutDetail;
  entry: Entry;
  settings: Settings;
  previous: WorkoutSet[];
  live: boolean;
  /** Its note's place is there, written in or not. */
  noted: boolean;
  onNoteGone: () => void;
  confirm: ReturnType<typeof useConfirm>[0];
  /** With a screen reader on there's no dragging, so moving is in the menu. */
  moveInMenu: boolean;
};

/** What can be done with an exercise of the workout. */
export function exerciseChoices({ db, workout, entry, settings, previous, live, noted, onNoteGone, confirm, moveInMenu }: About): Choices {
  const { exercise, sets } = entry;
  const index = workout.exercises.indexOf(entry);
  const others = workout.exercises.filter((e) => e.id !== entry.id);
  const logged = sets.filter((s) => s.completed_at != null).length;
  const unit = exercise.unit ?? settings.unit;
  // Warm-ups lead up to the first working set, at the weight it has or will take from last time.
  const first = sets.find((s) => s.tag === 'normal' || s.tag === 'failure');
  const workingKg = first && (first.weight_kg ?? matchPrevious(sets, previous).get(first.id)?.weight_kg);
  const warmups =
    live && exercise.kind === 'weight_reps' && workingKg && !sets.some((s) => s.tag === 'warmup')
      ? warmupSets(exercise, workingKg, unit)
      : [];
  return [
    {
      title: 'How To',
      icon: { ios: 'figure.strengthtraining.traditional', android: 'fitness_center' },
      onPress: () => openHowTo(db, entry.exercise_id),
    },
    warmups.length > 0 && {
      title: 'Add Warm-up Sets',
      icon: { ios: 'flame', android: 'local_fire_department' },
      onPress: () => {
        Haptics.selectionAsync();
        addWarmupSets(db, entry.id, warmups);
      },
    },
    setFields(exercise, sets).includes('weight') &&
      unitAction(exercise.unit, settings.unit, (unit) => updateExercise(db, entry.exercise_id, { unit })),
    noted && {
      title: 'Remove Note',
      icon: { ios: 'note.text', android: 'sticky_note_2' },
      onPress: () => {
        updateWorkoutExercise(db, entry.id, { notes: '' });
        onNoteGone();
      },
    },
    others.length > 0 && {
      title: 'Superset With',
      icon: { ios: 'link', android: 'link' },
      actions: others.map((o) => ({
        title: o.exercise.name,
        selected: !!entry.superset_id && o.superset_id === entry.superset_id,
        onPress: () => createSuperset(db, [entry.id, o.id]),
      })),
    },
    !!entry.superset_id && {
      title: 'Remove From Superset',
      icon: { ios: 'link.badge.plus', android: 'link_off' },
      onPress: () => leaveSuperset(db, entry.id),
    },
    moveInMenu &&
      index > 0 && {
        title: 'Move Up',
        icon: { ios: 'arrow.up', android: 'arrow_upward' },
        onPress: () => moveWorkoutExercise(db, entry.id, index - 1),
      },
    moveInMenu &&
      index < workout.exercises.length - 1 && {
        title: 'Move Down',
        icon: { ios: 'arrow.down', android: 'arrow_downward' },
        onPress: () => moveWorkoutExercise(db, entry.id, index + 1),
      },
    {
      title: 'Replace Exercise',
      icon: { ios: 'arrow.left.arrow.right', android: 'swap_horiz' },
      onPress: () => replaceExercise(db, workout, entry, confirm),
    },
    live && {
      title: 'Show One at a Time',
      icon: { ios: 'rectangle.portrait', android: 'crop_portrait' },
      onPress: () => {
        Haptics.selectionAsync();
        // It opens on this exercise while there's a set of it to do.
        if (logged < sets.length) focusOn(workout.id, entry.id);
        updateSetting(db, 'workout_view', 'one');
      },
    },
    {
      title: 'Remove Exercise',
      icon: { ios: 'trash', android: 'delete' },
      destructive: true,
      // Throws away what's been logged for it, so it asks first when there is any.
      onPress: async () => {
        if (logged > 0 && !(await confirm({ title: `Remove “${exercise.name}”?`, action: 'Remove Exercise' }))) return;
        removeWorkoutExercise(db, entry.id);
      },
    },
  ];
}

const TAGS: SetTag[] = ['warmup', 'normal', 'drop', 'failure'];
const EFFORTS = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10];

/** What kind of set it is, how hard it was, and its end. */
export function setChoices(db: Db, set: WorkoutSet, onRemove: () => void): Choices {
  const change = (patch: Parameters<typeof updateSet>[2]) => () => {
    Haptics.selectionAsync();
    updateSet(db, set.id, patch);
  };
  return [
    ...TAGS.map((tag) => ({ title: tagTitles[tag], selected: set.tag === tag, onPress: change({ tag }) })),
    {
      title: 'RPE',
      grid: true,
      actions: [
        ...EFFORTS.map((rpe) => ({ title: String(rpe), selected: set.rpe === rpe, onPress: change({ rpe: set.rpe === rpe ? null : rpe }) })),
        ...(set.rpe != null ? [{ title: 'Clear', onPress: change({ rpe: null }) }] : []),
      ],
    },
    { title: 'Delete Set', icon: { ios: 'trash', android: 'delete' }, destructive: true, onPress: onRemove },
  ];
}
