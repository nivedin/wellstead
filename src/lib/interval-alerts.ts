import * as Notifications from 'expo-notifications';
import { AppState } from 'react-native';

import { timerAlertsAllowed } from './exact-alarms';
import { intervalChanges, type IntervalPlan } from './interval';

const titles = { work: 'Work', rest: 'Rest', done: 'Done' };

/**
 * How many changes iOS has waiting at once. It keeps only an app's 64 soonest notifications, and a
 * long timer would take nearly all of them from the water, workout and rest reminders. More are
 * added whenever the app comes or goes, as the earlier ones pass. Android keeps them all.
 */
export const IOS_AHEAD = 32;
const ahead = () => (process.env.EXPO_OS === 'ios' ? IOS_AHEAD : Infinity);

type Timer = {
  plan: IntervalPlan;
  startedAt: number;
  changes: ReturnType<typeof intervalChanges>;
  /** The first change not scheduled yet. */
  next: number;
  /** Every one scheduled, rung or not, to take back when the timer stops. */
  alerts: { id: string; at: number }[];
};
let timer: Timer | null = null;

/** One at a time, so a top-up never schedules a change twice or outlives the timer it was for. */
let queue: Promise<void> = Promise.resolve();
function inTurn(task: () => Promise<void>): Promise<void> {
  queue = queue.then(task).catch(() => {
    // Notifications are unavailable; the timer still runs in the app.
  });
  return queue;
}

async function cancel(ids: string[]) {
  await Promise.all(
    ids.flatMap((id) => [
      Notifications.cancelScheduledNotificationAsync(id).catch(() => {}),
      Notifications.dismissNotificationAsync(id).catch(() => {}),
    ]),
  );
}

/** Schedules the changes still to come, up to `ahead` of them waiting at once. */
async function topUp() {
  if (!timer) return;
  const { plan, startedAt, changes } = timer;
  const now = Date.now();
  while (timer.next < changes.length && startedAt + changes[timer.next].at * 1000 <= now) timer.next += 1;
  const waiting = timer.alerts.filter(({ at }) => at > now).length;
  const due = changes.slice(timer.next, timer.next + Math.max(0, ahead() - waiting));
  timer.next += due.length;
  const alerts = await Promise.all(
    due.map(async ({ at, phase, round }) => {
      const date = startedAt + at * 1000;
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: titles[phase],
          body: phase === 'done' ? undefined : `Round ${round} of ${plan.rounds}`,
          sound: true,
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
      });
      return { id, at: date };
    }),
  );
  timer.alerts.push(...alerts);
}

AppState.addEventListener('change', () => {
  if (timer) inTurn(topUp);
});

/** Sounds each change while the app is in the background, for a timer started at `startedAt`. `due` as in `timerAlertsAllowed`. */
export function scheduleIntervalAlerts(plan: IntervalPlan, startedAt: number, due = false): Promise<void> {
  return inTurn(async () => {
    await stop();
    if (!(await timerAlertsAllowed(due))) return;
    timer = { plan, startedAt, changes: intervalChanges(plan), next: 0, alerts: [] };
    await topUp();
  });
}

async function stop() {
  const ids = timer?.alerts.map(({ id }) => id) ?? [];
  timer = null;
  await cancel(ids);
}

export function cancelIntervalAlerts(): Promise<void> {
  return inTurn(stop);
}
