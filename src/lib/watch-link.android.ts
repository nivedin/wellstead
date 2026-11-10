import { requireNativeModule, type EventSubscription } from 'expo-modules-core';

import { readWatchWorkout, type WatchPlan, type WatchWorkout } from './watch-sync';

const WatchLink = requireNativeModule<{
  publishPlan(json: string): void;
  publishWorkout(json: string | null): void;
  pendingWorkouts(): Promise<string[]>;
  forgetWorkout(id: string): void;
  addListener(event: 'onWatchWorkout' | 'onWatchSync', listener: () => void): EventSubscription;
}>('WatchLink');

export function publishWatchPlan(plan: WatchPlan) {
  WatchLink.publishPlan(JSON.stringify(plan));
}

export function publishWatchWorkout(workout: WatchWorkout | null) {
  WatchLink.publishWorkout(workout && JSON.stringify(workout));
}

export async function pendingWatchWorkouts(): Promise<WatchWorkout[]> {
  return (await WatchLink.pendingWorkouts()).flatMap((json) => readWatchWorkout(json) ?? []);
}

export function forgetWatchWorkout(id: string) {
  WatchLink.forgetWorkout(id);
}

export function onWatchWorkout(listener: () => void) {
  return WatchLink.addListener('onWatchWorkout', listener);
}

export function onWatchSync(listener: () => void) {
  return WatchLink.addListener('onWatchSync', listener);
}
