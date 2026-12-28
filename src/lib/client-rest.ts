import * as Notifications from 'expo-notifications';

import type { Client } from '@/db/clients';

import { timerAlertsAllowed } from './exact-alarms';
import { onAnswer } from './notification-answers';

const alertOf = (id: string) => `client-rest-${id}`;

type Rest = { name: string; endsAt: number };

/** What rings, by client. */
const ringing = new Map<string, Rest>();

// One at a time, so one that's taken back is never set after all.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = (task: () => Promise<unknown>) => {
  // Without notifications, the rest still ends in the app.
  queue = queue.then(task).catch(() => {});
};

function ring(id: string, { name, endsAt }: Rest) {
  inTurn(async () => {
    if (!(await timerAlertsAllowed()) || endsAt <= Date.now()) return;
    await Notifications.scheduleNotificationAsync({
      identifier: alertOf(id),
      content: { title: name, body: 'Rest over', sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: endsAt },
    });
  });
}

function takeBack(id: string) {
  inTurn(() => Notifications.cancelScheduledNotificationAsync(alertOf(id)));
  inTurn(() => Notifications.dismissNotificationAsync(alertOf(id)));
}

/**
 * Has the phone say whose rest is over, for when it's locked or in another app by then: for these clients as they rest
 * now, and nobody else. It rings though the app's screen has gone, as Android may close that any time.
 */
export function ringRestEnds(clients: Pick<Client, 'id' | 'name' | 'rest_ends_at'>[]): void {
  const resting = new Map<string, Rest>();
  for (const { id, name, rest_ends_at: endsAt } of clients) if (endsAt !== null) resting.set(id, { name, endsAt });

  for (const [id, was] of ringing) {
    const rest = resting.get(id);
    if (rest?.name === was.name && rest.endsAt === was.endsAt) continue;
    ringing.delete(id);
    takeBack(id);
  }
  for (const [id, rest] of resting) {
    if (ringing.has(id)) continue;
    ringing.set(id, rest);
    ring(id, rest);
  }
}

/** Does `open` when that's tapped, also as what opened the app. Returns what stops it. */
export const onRestAlert = (id: string, open: () => void) =>
  onAnswer(({ notification }) => (notification.request.identifier === alertOf(id) ? open : null));
