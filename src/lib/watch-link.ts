import type { WatchPlan, WatchWorkout } from './watch-sync';

// Web has no watch. `watch-link.native.ts` is the real one, and is held to these types.

export function watchReady() {
  return false;
}

export function onWatchState(_listener: (ready: boolean) => void) {
  return { remove() {} };
}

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
