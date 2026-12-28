import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { ringRestOver } from './sounds';

/** The one timed set being counted. It's kept as when it started, so it reads right after time away from the page. */
export type Running = { setId: string; startedAt: number };

const AWAKE = 'stopwatch';

let running: Running | null = null;
let reach: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: Running | null) {
  clearTimeout(reach);
  running = next;
  listeners.forEach((listener) => listener());
  // It doesn't matter enough to stop the count: the screen may sleep.
  (next ? activateKeepAwakeAsync(AWAKE) : deactivateKeepAwake(AWAKE)).catch(() => {});
}

/**
 * Starts counting a timed set up from zero, in place of any other. Reaching `target`, the time the set had, is felt and
 * heard, and the count carries on; outside the app the workout's card tells of it. Given when it started, a count goes on
 * from there with a new target.
 */
export function startStopwatch(setId: string, target: number | null, startedAt = Date.now()): void {
  const at = startedAt + (target ?? 0) * 1000;
  set({ setId, startedAt });
  if (target == null || at <= Date.now()) return;
  reach = setTimeout(() => {
    // A timer held up in the background fires late, long after the notification rang.
    if (Date.now() - at > 1000) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (AppState.currentState === 'active') ringRestOver();
  }, at - Date.now());
}

/**
 * Stops the count and returns the whole seconds it ran. Null when nothing was counting, when it
 * was another set's (given `setId`), or under a second in: a slip, not a set.
 */
export function stopStopwatch(setId?: string): number | null {
  if (!running || (setId !== undefined && running.setId !== setId)) return null;
  const seconds = Math.floor((Date.now() - running.startedAt) / 1000);
  set(null);
  return seconds >= 1 ? seconds : null;
}

/** The set being timed and when its count started, or null with none. */
export const useRunning = (): Running | null =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => running,
  );

/** When this set's count started, or null while it isn't the one counting. */
export function useStopwatch(setId: string): number | null {
  const current = useRunning();
  return current?.setId === setId ? current.startedAt : null;
}
