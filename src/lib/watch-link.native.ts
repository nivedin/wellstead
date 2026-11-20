import { requireNativeModule, type EventSubscription } from 'expo-modules-core';

import { readWatchWorkout, type WatchPlan, type WatchWorkout } from './watch-sync';

// The Data Layer on Android (`modules/watch-link/android`), WatchConnectivity on iPhone (`…/ios`).
const WatchLink = requireNativeModule<{
  watchReady(): boolean;
  publishPlan(json: string): void;
  publishWorkout(json: string | null): void;
  pendingWorkouts(): Promise<string[]>;
  forgetWorkout(id: string): void;
  addListener(event: 'onWatchWorkout' | 'onWatchSync', listener: () => void): EventSubscription;
  addListener(event: 'onWatchState', listener: (event: { ready: boolean }) => void): EventSubscription;
}>('WatchLink');

const ios = process.env.EXPO_OS === 'ios';

/**
 * Whether there's a watch with the app on it to send to. On iPhone, a paired Apple Watch with
 * Wellstead installed. Android puts the items out either way, and a Wear watch takes them when it can.
 */
export function watchReady() {
  return !ios || WatchLink.watchReady();
}

export function onWatchState(listener: (ready: boolean) => void) {
  if (!ios) return { remove() {} };
  return WatchLink.addListener('onWatchState', ({ ready }) => listener(ready));
}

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

// The same calls as the stubs that web and tsc see.
({
  watchReady,
  onWatchState,
  publishWatchPlan,
  publishWatchWorkout,
  pendingWatchWorkouts,
  forgetWatchWorkout,
  onWatchWorkout,
  onWatchSync,
}) satisfies typeof import('./watch-link');
