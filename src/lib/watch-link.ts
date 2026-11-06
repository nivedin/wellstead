import type { WatchPlan, WatchWorkout } from './watch-sync';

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
