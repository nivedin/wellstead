import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Notifications from 'expo-notifications';

import { timerAlertsAllowed } from './exact-alarms';
import { hideRestCountdown, showRestCountdown } from './rest-countdown';

// In the foreground the rest bar and haptics already signal the end of rest.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/**
 * One fixed name for the one "rest over" there can be: scheduling under it again replaces the last,
 * and it can still be cancelled after the app was killed and reopened mid-rest.
 */
const REST_OVER = 'rest-over';

/** Scheduling and cancelling take their turn here, so a later call never overtakes an earlier one. */
let queue: Promise<void> = Promise.resolve();

function inTurn(task: () => Promise<void>): Promise<void> {
  // Notifications may be unavailable (for example in Expo Go); the in-app timer still works.
  queue = queue.then(task).catch(() => {});
  return queue;
}

const ring = createAudioPlayer(require('../../assets/sounds/beep.wav'));

/** The sound of rest ending with the app open. In the background, the notification rings instead. */
export async function ringRestOver(): Promise<void> {
  await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' });
  for (const delay of [0, 320]) {
    setTimeout(() => {
      ring.seekTo(0);
      ring.play();
    }, delay);
  }
}

/**
 * Android's countdown is a notification, so it waits for notifications to be allowed. iOS's is a
 * Live Activity, which has its own permission.
 */
const countdownIsNotification = process.env.EXPO_OS !== 'ios';

/** Schedules the "rest over" notification for when the app is in the background, in place of any before it. */
export function scheduleRestAlert(endsAt: number): Promise<void> {
  return inTurn(async () => {
    if (!countdownIsNotification) showRestCountdown(endsAt);
    if (!(await timerAlertsAllowed())) return;
    if (countdownIsNotification) showRestCountdown(endsAt);
    await Notifications.scheduleNotificationAsync({
      identifier: REST_OVER,
      content: { title: 'Rest over', sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: endsAt },
    });
  });
}

export function cancelRestAlert(): Promise<void> {
  return inTurn(async () => {
    hideRestCountdown();
    await Notifications.cancelScheduledNotificationAsync(REST_OVER);
  });
}
