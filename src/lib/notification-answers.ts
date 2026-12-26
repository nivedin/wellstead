import * as Notifications from 'expo-notifications';

type Answer = Notifications.NotificationResponse;

/** Answers already acted on. One can arrive twice: as it happens, and as what last opened the app. */
const taken = new Set<string>();

/** Tells one answer from the next: what was tapped, on which notification, and when that one was shown. */
const keyOf = ({ actionIdentifier, notification: { date, request } }: Answer) => `${request.identifier}:${actionIdentifier}@${date}`;

/**
 * Acts once on each answer to a notification: those given while the app runs, and the one that opened it, which came
 * before anything was listening. `on` gives what to do about one, or null for one that isn't its own. Returns what
 * stops it.
 */
export function onAnswer(on: (answer: Answer) => (() => void) | null): () => void {
  const take = (answer: Answer | null) => {
    const act = answer && on(answer);
    if (!answer || !act || taken.has(keyOf(answer))) return;
    taken.add(keyOf(answer));
    try {
      // Nothing can hand this one over again, even to an app that starts afresh.
      Notifications.clearLastNotificationResponse();
    } catch {
      // It can't be cleared here; it's taken all the same.
    }
    act();
  };
  try {
    const subscription = Notifications.addNotificationResponseReceivedListener(take);
    try {
      take(Notifications.getLastNotificationResponse());
    } catch {
      // Only answers from here on, then.
    }
    return () => subscription.remove();
  } catch {
    // Notifications are unavailable (for example in Expo Go).
    return () => {};
  }
}
