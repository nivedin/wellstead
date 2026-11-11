/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { openTestDb } from '../db/test-db';
import { getAccount, startAccount } from '../db/sync';

// The phone's secure store and Google's sheet, which only exist on a phone.
const kept = new Map<string, string>();
mock.module('expo-secure-store', {
  exports: {
    getItemAsync: async (key: string) => kept.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void kept.set(key, value),
    deleteItemAsync: async (key: string) => void kept.delete(key),
  },
});
const quiet = async () => {};
// By the file `require` finds, which isn't the one `import` does.
mock.module(require.resolve('react-native-nitro-google-signin'), {
  exports: {
    GoogleOneTapSignIn: { configure: quiet, checkPlayServices: quiet, signOut: quiet, revokeAccess: quiet },
    isNoSavedCredentialFoundResponse: () => false,
    isSuccessResponse: () => false,
  },
});

/** The server's sessions, and whether it can be reached. */
const server = { sessions: new Set<string>(), reachable: true, asked: [] as string[] };
mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
  if (!server.reachable) throw new TypeError('Network request failed');
  const token = (init.headers as Record<string, string>).Authorization?.replace('Bearer ', '');
  server.asked.push(`${init.method} ${new URL(url).pathname}`);
  if (!server.sessions.delete(token)) return new Response(null, { status: 401 });
  return new Response(null, { status: 204 });
});

const profile = { email: 'sam@example.com', name: 'Sam Lee', given_name: 'Sam', photo: null };

describe('account', async () => {
  const { endLeftSessions, signInWithGoogle, signOut } = await import('./account');

  async function signedIn(token: string) {
    const db = await openTestDb();
    await startAccount(db, profile, { sendAll: false });
    kept.set('session_token', token);
    server.sessions.add(token);
    return db;
  }

  it('ends the session on the server when signing out', async () => {
    const db = await signedIn('one');
    assert.equal(await signOut(db), 0);
    await endLeftSessions();
    assert.equal(await getAccount(db), null);
    assert.equal(server.sessions.size, 0);
    assert.equal(kept.size, 0);
  });

  it('ends a session left while the server couldn’t be reached, once it can', async () => {
    const db = await signedIn('two');
    server.reachable = false;
    assert.equal(await signOut(db), 0);
    await endLeftSessions();
    assert.equal(await getAccount(db), null);
    assert.equal(kept.has('session_token'), false);
    assert.deepEqual([...server.sessions], ['two']);

    // Signed in again since, and out again: both are ended, and neither is asked for twice.
    await startAccount(db, profile, { sendAll: false });
    kept.set('session_token', 'three');
    server.sessions.add('three');
    assert.equal(await signOut(db), 0);
    server.reachable = true;
    server.asked.length = 0;
    await endLeftSessions();
    assert.equal(server.sessions.size, 0);
    assert.equal(kept.size, 0);
    await endLeftSessions();
    assert.equal(server.asked.length, 2);
  });

  it('forgets a session the server has ended already', async () => {
    const db = await signedIn('four');
    server.sessions.clear();
    await signOut(db);
    await endLeftSessions();
    assert.equal(kept.size, 0);
  });

  it('doesn’t sign in over an account', async () => {
    const db = await signedIn('five');
    server.asked.length = 0;
    assert.equal(await signInWithGoogle(db), null);
    assert.equal(server.asked.length, 0);
  });
});
