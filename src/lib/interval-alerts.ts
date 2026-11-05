import * as Notifications from 'expo-notifications';

import { intervalChanges, type IntervalPlan } from './interval';

const titles = { work: 'Work', rest: 'Rest', done: 'Done' };
let scheduled: string[] = [];
let run = 0;

async function cancel(ids: string[]) {
  await Promise.all(
    ids.flatMap((id) => [
      Notifications.cancelScheduledNotificationAsync(id).catch(() => {}),
      Notifications.dismissNotificationAsync(id).catch(() => {}),
    ]),
  );
}

/** Sounds each change while the app is in the background, for a timer started at `startedAt`. */
export async function scheduleIntervalAlerts(plan: IntervalPlan, startedAt: number): Promise<void> {
  await cancelIntervalAlerts();
  const thisRun = run;
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted && !(await Notifications.requestPermissionsAsync()).granted) return;
    const upcoming = intervalChanges(plan).filter(({ at }) => startedAt + at * 1000 > Date.now());
    const ids = await Promise.all(
      upcoming.map(({ at, phase, round }) =>
        Notifications.scheduleNotificationAsync({
          content: {
            title: titles[phase],
            body: phase === 'done' ? undefined : `Round ${round} of ${plan.rounds}`,
            sound: true,
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: startedAt + at * 1000 },
        }),
      ),
    );
    // Paused or ended while these were being scheduled.
    if (thisRun === run) scheduled = ids;
    else await cancel(ids);
  } catch {
    // Notifications are unavailable; the timer still runs in the app.
  }
}

export async function cancelIntervalAlerts(): Promise<void> {
  run += 1;
  const ids = scheduled;
  scheduled = [];
  await cancel(ids);
}
