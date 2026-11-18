/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, before, describe, it, mock } from 'node:test';

// The phone's notifications and app state, which only exist on a phone.
const pending = new Map<string, number>();
let made = 0;
mock.module('expo-notifications', {
  exports: {
    SchedulableTriggerInputTypes: { DATE: 'date' },
    getPermissionsAsync: async () => ({ granted: true }),
    scheduleNotificationAsync: async ({ trigger }: { trigger: { date: number } }) => {
      const id = String(made++);
      pending.set(id, trigger.date);
      return id;
    },
    cancelScheduledNotificationAsync: async (id: string) => void pending.delete(id),
    dismissNotificationAsync: async () => {},
  },
});
const appStateListeners: (() => void)[] = [];
mock.module('react-native', {
  exports: {
    AppState: { addEventListener: (_: string, listener: () => void) => void appStateListeners.push(listener) },
  },
});

let alerts: typeof import('./interval-alerts');
before(async () => {
  alerts = await import('./interval-alerts');
});

/** Thirty rounds with rest: 59 changes, a minute apart. */
const plan = { work: 30, rest: 30, rounds: 30 };
const start = 1_000_000;
let now = start;
mock.method(Date, 'now', () => now);

/** What's still to ring, as seconds into the timer. */
const waiting = () =>
  [...pending.values()]
    .filter((at) => at > now)
    .map((at) => (at - start) / 1000)
    .sort((a, b) => a - b);

/** The app comes or goes, and the top-up it starts has run. */
async function appStateChanges() {
  appStateListeners.forEach((listener) => listener());
  await new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(async () => {
  await alerts.cancelIntervalAlerts();
  pending.clear();
  now = start;
  delete process.env.EXPO_OS;
});

describe('interval alerts', () => {
  it('schedules every change on Android', async () => {
    process.env.EXPO_OS = 'android';
    await alerts.scheduleIntervalAlerts(plan, start);
    assert.equal(waiting().length, 59);
  });

  it('keeps only the next few waiting on iOS, and tops them up as the app comes and goes', async () => {
    process.env.EXPO_OS = 'ios';
    await alerts.scheduleIntervalAlerts(plan, start);
    assert.equal(waiting().length, alerts.IOS_AHEAD);
    assert.equal(waiting()[0], 30);

    // Ten changes ring with the app open; it goes to the background.
    now = start + 300 * 1000 + 1;
    await appStateChanges();
    assert.equal(waiting().length, alerts.IOS_AHEAD);
    assert.equal(waiting()[0], 330);
    assert.equal(new Set(pending.values()).size, pending.size, 'no change is scheduled twice');

    // Near the end, only what's left.
    now = start + 1700 * 1000;
    await appStateChanges();
    assert.deepEqual(waiting(), [1710, 1740, 1770]);
  });

  it('skips changes already past when resumed', async () => {
    process.env.EXPO_OS = 'ios';
    now = start + 1765 * 1000;
    await alerts.scheduleIntervalAlerts(plan, start);
    assert.deepEqual(waiting(), [1770]);
  });

  it('takes every alert back when stopped, and adds none after', async () => {
    process.env.EXPO_OS = 'ios';
    await alerts.scheduleIntervalAlerts(plan, start);
    await alerts.cancelIntervalAlerts();
    assert.equal(pending.size, 0);
    await appStateChanges();
    assert.equal(pending.size, 0);
  });
});
