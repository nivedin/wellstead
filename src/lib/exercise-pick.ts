import { router } from 'expo-router';

let pending: ((exerciseIds: string[]) => void) | null = null;

/** Opens the exercise picker; `onPick` receives the chosen ids when the user confirms. */
export function pickExercises(onPick: (exerciseIds: string[]) => void, options: { single?: boolean } = {}) {
  pending = onPick;
  router.push({ pathname: '/exercise-picker', params: options.single ? { single: '1' } : {} });
}

export function resolvePick(exerciseIds: string[]) {
  const callback = pending;
  pending = null;
  callback?.(exerciseIds);
}
