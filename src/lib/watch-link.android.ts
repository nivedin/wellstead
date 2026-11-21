import { requireNativeModule, type EventSubscription } from 'expo-modules-core';

import { readWatchHeart, readWatchWorkout, type WatchHeart, type WatchPlan, type WatchWorkout } from './watch-sync';

const WatchLink = requireNativeModule<{
  publishPlan(json: string): void;
  publishWorkout(json: string | null): void;
  pendingWorkouts(): Promise<string[]>;
  forgetWorkout(id: string): void;
  listenHeart(): void;
  pendingHearts(): Promise<string[]>;
  forgetHeart(id: string): void;
  addListener(event: 'onWatchWorkout' | 'onWatchSync', listener: () => void): EventSubscription;
  addListener(event: 'onWatchHeart', listener: (event: { json: string; node: string }) => void): EventSubscription;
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

/** Asks the watches in reach for their live heart rate, for the next `HEART_LEASE`. */
export function listenWatchHeart() {
  WatchLink.listenHeart();
}

/** Each live heart rate a watch sends, with the watch it came from. */
export function onWatchHeart(listener: (heart: WatchHeart, node: string) => void) {
  return WatchLink.addListener('onWatchHeart', ({ json, node }) => {
    const heart = readWatchHeart(json);
    if (heart) listener(heart, node);
  });
}

/** The heart rate of workouts the watches have finished with, waiting to be taken in. */
export async function pendingWatchHearts(): Promise<WatchHeart[]> {
  return (await WatchLink.pendingHearts()).flatMap((json) => readWatchHeart(json) ?? []);
}

export function forgetWatchHeart(workoutId: string) {
  WatchLink.forgetHeart(workoutId);
}
