import { router } from 'expo-router';

let pending: ((exerciseIds: string[]) => void) | null = null;

/**
 * Opens the exercise picker; `onPick` receives the chosen ids when the user confirms. `around` is
 * what the workout or template already holds and `replacing` the exercise to swap, which shape what
 * it recommends.
 */
export function pickExercises(
  onPick: (exerciseIds: string[]) => void,
  options: { single?: boolean; around?: string[]; replacing?: string } = {},
) {
  pending = onPick;
  router.push({
    pathname: '/exercise-picker',
    params: {
      ...(options.single && { single: '1' }),
      ...(options.around?.length && { around: options.around.join(',') }),
      ...(options.replacing && { replacing: options.replacing }),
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
  fill: { name: string; muscle?: string; equipment?: string },
  onCreate: (exerciseId: string) => void,
) {
  created = onCreate;
  router.push({ pathname: '/exercise-new', params: fill });
}

/** Whether someone was waiting for the new exercise, and so took care of leaving. */
export function resolveNewExercise(exerciseId: string): boolean {
  const callback = created;
  created = null;
  callback?.(exerciseId);
  return callback != null;
}
