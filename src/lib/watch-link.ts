import type { WatchHeart, WatchPlan, WatchWorkout } from './watch-sync';

export function publishWatchPlan(_plan: WatchPlan) {}

export function publishWatchWorkout(_workout: WatchWorkout | null) {}

export async function pendingWatchWorkouts(): Promise<WatchWorkout[]> {
  return [];
}

export function forgetWatchWorkout(_id: string) {}

export function onWatchWorkout(_listener: () => void) {
  return { remove() {} };
}

export function onWatchSync(_listener: () => void) {
  return { remove() {} };
}

export function listenWatchHeart() {}

export function onWatchHeart(_listener: (heart: WatchHeart, node: string) => void) {
  return { remove() {} };
}

export async function pendingWatchHearts(): Promise<WatchHeart[]> {
  return [];
}

export function forgetWatchHeart(_workoutId: string) {}
