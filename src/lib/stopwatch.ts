import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Notifications from 'expo-notifications';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { ringRestOver } from './sounds';
import { formatDuration } from './units';

/** The one timed set being counted. It's kept as when it started, so it reads right after time away from the page. */
export type Running = { setId: string; startedAt: number };

const REACHED = 'stopwatch-reached';
const AWAKE = 'stopwatch';

let running: Running | null = null;
let reach: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

/** The background alert is cancelled and scheduled in turn, so one stopwatch's never outlives the next. */
let queue: Promise<void> = Promise.resolve();

/** `alert` is the background notification for the time it should reach, if it has one. */
function set(next: Running | null, alert?: { at: number; title: string; body: string }) {
  clearTimeout(reach);
  running = next;
  listeners.forEach((listener) => listener());
  // Neither matters enough to stop the count: the screen may sleep, or the background alert not sound.
  (next ? activateKeepAwakeAsync(AWAKE) : deactivateKeepAwake(AWAKE)).catch(() => {});
  queue = queue
    .then(async () => {
      await Notifications.cancelScheduledNotificationAsync(REACHED);
      if (!alert || running !== next || !(await Notifications.getPermissionsAsync()).granted) return;
      // With the app open the handler in rest-alert keeps this one quiet.
      await Notifications.scheduleNotificationAsync({
        identifier: REACHED,
        content: { title: alert.title, body: alert.body, sound: true },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: alert.at },
      });
    })
    .catch(() => {});
}

/**
 * Starts counting a timed set up from zero, in place of any other. Reaching `target`, the time the
 * set had, is felt and heard, and the count carries on. `title` names it in the background alert.
 * Given when it started, a count goes on from there with a new target.
 */
export function startStopwatch(setId: string, target: number | null, title: string, startedAt = Date.now()): void {
  const at = startedAt + (target ?? 0) * 1000;
  const ahead = target != null && at > Date.now();
  set({ setId, startedAt }, ahead ? { at, title, body: formatDuration(target) } : undefined);
  if (!ahead) return;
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
