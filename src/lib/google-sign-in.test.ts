/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, it, mock } from 'node:test';

import { getAccount } from '../db/sync';
import { openTestDb } from '../db/test-db';

// As on Android, where Google is the only way in.
process.env.EXPO_OS = 'android';

const kept = new Map<string, string>();
mock.module('expo-secure-store', {
  exports: {
    getItemAsync: async (key: string) => kept.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void kept.set(key, value),
    deleteItemAsync: async (key: string) => void kept.delete(key),
  },
});
mock.module('expo-crypto', { exports: {} });
mock.module('expo-apple-authentication', { exports: { AppleAuthenticationScope: {} } });

/** Who hears of the app coming and going. */
const hears = new Set<(state: string) => void>();
mock.module('react-native', {
  exports: {
    AppState: {
      addEventListener: (_: string, hear: (state: string) => void) => {
        hears.add(hear);
        return { remove: () => hears.delete(hear) };
      },
    },
  },
});
const goes = (state: string) => hears.forEach((hear) => hear(state));

/** The sheets Google showed, and the account each gives: none is there to give, it's backed out of, or it never says. */
const google = { shown: [] as string[], gives: {} as Record<string, string | null> };
const sheet = (name: string) => async () => {
  google.shown.push(name);
  const given = google.gives[name];
  if (given === 'never') return new Promise(() => {});
  return given ? { type: 'success', data: { idToken: given } } : { type: given === null ? 'none' : 'cancelled', data: null };
};
const quiet = async () => {};
// By the file `require` finds, which isn't the one `import` does.
mock.module(require.resolve('react-native-nitro-google-signin'), {
  exports: {
    GoogleOneTapSignIn: {
      configure: quiet,
      checkPlayServices: quiet,
      signOut: quiet,
      revokeAccess: quiet,
      signIn: sheet('used before'),
      createAccount: sheet('every account'),
      presentExplicitSignIn: sheet('button'),
    },
    isNoSavedCredentialFoundResponse: (r: { type: string }) => r.type === 'none',
    isSuccessResponse: (r: { type: string }) => r.type === 'success',
  },
});

/** The server lets in whoever Google's token names. */
mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
  const { idToken } = init.body ? (JSON.parse(String(init.body)) as { idToken?: string }) : {};
  const answer = url.endsWith('/auth/google')
    ? {
        token: `session of ${idToken}`,
        profile: { email: idToken, name: 'Sam', given_name: 'Sam', photo: null },
        data: { workouts: 0, templates: 0, weigh_ins: 0, drinks: 0 },
        identities: [{ provider: 'google', email: idToken }],
      }
    : { cursor: 0, changes: [], more: false };
  return new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } });
});

let account: typeof import('./account');
before(async () => {
  account = await import('./account');
});

it('offers the Google account used here before, and every one on the phone after a sign-out', async () => {
  const { finishSignIn, signIn, signOut } = account;
  const db = await openTestDb();
  const signInWith = async (gives: typeof google.gives) => {
    google.shown.length = 0;
    google.gives = gives;
    const pending = await signIn(db, 'google');
    if (pending) await finishSignIn(db, pending);
    return (await getAccount(db))?.email ?? null;
  };
  // New to the app: there's none it was used with.
  assert.equal(await signInWith({ 'used before': null, 'every account': 'wrong@example.com' }), 'wrong@example.com');
  assert.deepEqual(google.shown, ['used before', 'every account']);

  // That wasn't the account they meant, and Google's first sheet has no other.
  await signOut(db, { discard: true });
  const both = { 'used before': 'wrong@example.com', 'every account': 'right@example.com' };
  assert.equal(await signInWith({ ...both, 'every account': '' }), null);
  assert.equal(await signInWith(both), 'right@example.com');
  assert.deepEqual(google.shown, ['every account']);

  // On a new phone nothing says they signed out: the account used before goes first again.
  await signOut(db, { discard: true });
  kept.clear();
  assert.equal(await signInWith(both), 'wrong@example.com');
  assert.deepEqual(google.shown, ['used before']);
  await signOut(db, { discard: true });
});

it('takes a sheet that never answers for one backed out of, once they’re back in the app a while', async (t) => {
  const db = await openTestDb();
  kept.clear();
  google.shown.length = 0;
  google.gives = { 'used before': 'never' };
  let answered = false;
  const asked = account.signIn(db, 'google').finally(() => (answered = true));
  const moment = () => new Promise((resolve) => setImmediate(resolve));
  while (google.shown.length === 0) await moment();
  t.mock.timers.enable({ apis: ['setTimeout'] });

  // One sheet gives way to the next, and they take their time over it.
  goes('background');
  goes('active');
  t.mock.timers.tick(1000);
  goes('background');
  t.mock.timers.tick(600_000);
  await moment();
  assert.equal(answered, false);

  // They're back by the app's icon, which closed it.
  goes('active');
  t.mock.timers.tick(3000);
  await moment();
  assert.equal(answered, false);
  t.mock.timers.tick(1000);
  assert.equal(await asked, null);
  assert.equal(hears.size, 0);

  // It can be asked for again.
  google.gives = { 'used before': 'right@example.com' };
  assert.equal((await account.signIn(db, 'google'))?.profile.email, 'right@example.com');
  assert.equal(hears.size, 0);
});
