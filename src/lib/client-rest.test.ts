/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';

// The phone's notifications, which only exist on a phone.
const pending = new Map<string, { title: string; at: number }>();
let calls: string[] = [];
type Request = { identifier: string; content: { title: string }; trigger: { date: number } };
mock.module('expo-notifications', {
  exports: {
    SchedulableTriggerInputTypes: { DATE: 'date' },
    getPermissionsAsync: async () => ({ granted: true }),
    scheduleNotificationAsync: async ({ identifier, content, trigger }: Request) => {
      calls.push(`set ${identifier}`);
      pending.set(identifier, { title: content.title, at: trigger.date });
    },
    cancelScheduledNotificationAsync: async (id: string) => {
      calls.push(`cancel ${id}`);
      pending.delete(id);
    },
    dismissNotificationAsync: async () => {},
  },
});
mock.module('react-native', { exports: { AppState: {} } });

let rest: typeof import('./client-rest');
before(async () => {
  rest = await import('./client-rest');
});

const soon = Date.now() + 90_000;
const client = (id: string, name: string, rest_ends_at: number | null) => ({ id, name, rest_ends_at });
async function ringing(clients: ReturnType<typeof client>[]) {
  rest.ringRestEnds(clients);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return [...pending.values()];
}

beforeEach(async () => {
  await ringing([]);
  calls = [];
});

describe('ringRestEnds', () => {
  it('says whose rest is over, for each who rests', async () => {
    const clients = [client('m', 'Maya', soon), client('a', 'Arjun', soon + 5000), client('z', 'Zoë', null)];
    assert.deepEqual(await ringing(clients), [
      { title: 'Maya', at: soon },
      { title: 'Arjun', at: soon + 5000 },
    ]);
  });

  it('leaves what’s set alone while nothing about it changes', async () => {
    await ringing([client('m', 'Maya', soon)]);
    calls = [];
    // Another starts to rest, and the list is read again.
    await ringing([client('m', 'Maya', soon), client('a', 'Arjun', soon)]);
    await ringing([client('m', 'Maya', soon), client('a', 'Arjun', soon)]);
    assert.deepEqual(calls, ['set client-rest-a']);
  });

  it('follows a rest that’s made longer, and a new name', async () => {
    await ringing([client('m', 'Maya', soon)]);
    assert.deepEqual(await ringing([client('m', 'Maya', soon + 15_000)]), [{ title: 'Maya', at: soon + 15_000 }]);
    assert.deepEqual(await ringing([client('m', 'Maya Rao', soon + 15_000)]), [{ title: 'Maya Rao', at: soon + 15_000 }]);
  });

  it('goes with a rest that’s skipped, and with its client', async () => {
    await ringing([client('m', 'Maya', soon), client('a', 'Arjun', soon)]);
    assert.deepEqual(await ringing([client('m', 'Maya', null), client('a', 'Arjun', soon)]), [{ title: 'Arjun', at: soon }]);
    assert.deepEqual(await ringing([]), []);
  });

  it('sets none for a rest that’s over already', async () => {
    assert.deepEqual(await ringing([client('m', 'Maya', Date.now() - 1)]), []);
  });
});
