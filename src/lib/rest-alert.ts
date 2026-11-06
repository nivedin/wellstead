import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Notifications from 'expo-notifications';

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

let scheduledId: string | null = null;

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

/** Schedules the "rest over" notification for when the app is in the background. */
export async function scheduleRestAlert(endsAt: number): Promise<void> {
  await cancelRestAlert();
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted && !(await Notifications.requestPermissionsAsync()).granted) return;
    showRestCountdown(endsAt);
    scheduledId = await Notifications.scheduleNotificationAsync({
      content: { title: 'Rest over', sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: endsAt },
    });
  } catch {
    // Notifications are unavailable (for example in Expo Go); the in-app timer still works.
  }
}

export async function cancelRestAlert(): Promise<void> {
  hideRestCountdown();
  if (!scheduledId) return;
  const id = scheduledId;
  scheduledId = null;
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}
