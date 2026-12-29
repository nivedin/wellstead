import { router } from 'expo-router';

import type { Db, Exercise } from '@/db/types';

import { ofClient } from './of-client';

let pending: ((exerciseIds: string[]) => void) | null = null;

/**
 * Opens the exercise picker; `onPick` receives the chosen ids when the user confirms. `around` is
 * what the workout or template already holds and `replacing` the exercise to swap, which shape what
 * it recommends. `merging` is an exercise to fold into another: one choice of its own kind, never
 * itself, and confirmed in the picker before `onPick` hears of it. `search` opens it searched for that, to
 * choose one exercise for it.
 */
export function pickExercises(
  db: Db,
  onPick: (exerciseIds: string[]) => void,
  options: {
    single?: boolean;
    around?: string[];
    replacing?: string;
    merging?: Pick<Exercise, 'id' | 'kind'>;
    search?: string;
  } = {},
) {
  pending = onPick;
  router.push({
    pathname: '/exercise-picker',
    params: {
      ...ofClient(db),
      ...(options.single && { single: '1' }),
      ...(options.around?.length && { around: options.around.join(',') }),
      ...(options.replacing && { replacing: options.replacing }),
      ...(options.merging && { merging: options.merging.id, kind: options.merging.kind }),
      ...(options.search && { single: '1', search: options.search }),
    },
  });
}

export function resolvePick(exerciseIds: string[]) {
  const callback = pending;
  pending = null;
  callback?.(exerciseIds);
}

let created: ((exerciseId: string) => void) | null = null;

/**
 * Opens New Exercise, filled in from the picker's search and filters. `onCreate` receives the new
 * id when it's saved, and leaves the screen itself.
 */
export function newExercise(
  db: Db,
  fill: { name: string; muscle?: string; equipment?: string },
  onCreate: (exerciseId: string) => void,
) {
  created = onCreate;
  router.push({ pathname: '/exercise-new', params: { ...fill, ...ofClient(db) } });
}

/** Whether someone was waiting for the new exercise, and so took care of leaving. */
export function resolveNewExercise(exerciseId: string): boolean {
  const callback = created;
  created = null;
  callback?.(exerciseId);
  return callback != null;
}
