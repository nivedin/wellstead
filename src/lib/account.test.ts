/// <reference types="node" />
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { afterEach, describe, it, mock } from 'node:test';

import { openTestDb } from '../db/test-db';
import { getAccount, localSummary, startAccount } from '../db/sync';
import { logWater } from '../db/water';
import type { AppleProof, Identity, SignInResponse } from './sync-protocol';

// The phone's secure store and Google's sheet, which only exist on a phone.
const kept = new Map<string, string>();
/** Runs once, at the next read of the session token. */
let onTokenRead: (() => void) | undefined;
mock.module('expo-secure-store', {
  exports: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 3,
    getItemAsync: async (key: string) => {
      if (key === 'session_token' && onTokenRead) {
        const hook = onTokenRead;
        onTokenRead = undefined;
        hook();
      }
      return kept.get(key) ?? null;
    },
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
mock.module('react-native', { exports: { AppState: {} } });
mock.module('expo-crypto', {
  exports: {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    getRandomBytes: (n: number) => new Uint8Array(randomBytes(n)),
    digestStringAsync: async (_: string, data: string) => sha256(data),
  },
});

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** Apple's sheet: what it was asked, and what it answers next. */
const apple = {
  asked: [] as { requestedScopes?: number[]; nonce?: string }[],
  answer: null as null | { user: string; givenName?: string; familyName?: string } | 'cancel' | 'fail',
};
mock.module('expo-apple-authentication', {
  exports: {
    AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
    signInAsync: async (options: { requestedScopes?: number[]; nonce?: string }) => {
      apple.asked.push(options);
      const answer = apple.answer;
      if (answer === null || answer === 'cancel') {
        throw Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' });
      }
      if (answer === 'fail') throw Object.assign(new Error('unknown'), { code: 'ERR_REQUEST_UNKNOWN' });
      return {
        user: answer.user,
        identityToken: `token-for-${options.nonce}`,
        authorizationCode: 'code',
        fullName: answer.givenName ? { givenName: answer.givenName, familyName: answer.familyName ?? null } : null,
        email: null,
      };
    },
  },
});

const profile = { email: 'sam@example.com', name: 'Sam Lee', given_name: 'Sam', photo: null };

/** The server: its sessions, whether it can be reached, what it was asked, and how it answers the rest. */
const server = {
  sessions: new Set<string>(),
  reachable: true,
  asked: [] as string[],
  bodies: [] as unknown[],
  /** The session each request was sent with. */
  tokens: [] as (string | undefined)[],
  answer: null as null | ((path: string, body: unknown) => Response),
};
async function fetchMock(url: string, init: RequestInit) {
  if (!server.reachable) throw new TypeError('Network request failed');
  const token = (init.headers as Record<string, string>).Authorization?.replace('Bearer ', '');
  const path = new URL(url).pathname;
  const body = init.body ? JSON.parse(String(init.body)) : undefined;
  server.asked.push(`${init.method} ${path}`);
  server.bodies.push(body);
  server.tokens.push(token);
  if (path.startsWith('/auth/') && !path.startsWith('/auth/sign-out')) return server.answer!(path, body);
  if (!token || !server.sessions.has(token)) return new Response(null, { status: 401 });
  if (path === '/sync') return json({ cursor: 0, changes: [], more: false });
  if (path.startsWith('/auth/sign-out') || (path === '/account' && init.method === 'DELETE')) {
    server.sessions.delete(token);
    return new Response(null, { status: 204 });
  }
  return server.answer!(path, body);
}
mock.method(globalThis, 'fetch', fetchMock);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const appleOnly: Identity[] = [{ provider: 'apple', email: 'x9k@privaterelay.appleid.com' }];

/** What the server answers a sign-in to an account with nothing in it. */
const signedIn = (token: string, identities: Identity[] = appleOnly): SignInResponse => (
  server.sessions.add(token),
  {
    token,
    profile,
    data: { workouts: 0, templates: 0, weigh_ins: 0, drinks: 0 },
    identities,
  }
);

describe('account', async () => {
  const {
    addable,
    ApiError,
    deleteAccount,
    endLeftSessions,
    finishSignIn,
    googleEmailToRevoke,
    linkIdentity,
    onNewSession,
    proverFor,
    removable,
    requestSync,
    signIn,
    signOut,
    switchAccount,
    unlinkIdentity,
  } = await import('./account');

  afterEach(() => {
    apple.asked.length = 0;
    apple.answer = null;
    server.answer = null;
    server.asked.length = 0;
    server.bodies.length = 0;
    server.tokens.length = 0;
    onTokenRead = undefined;
    delete process.env.EXPO_OS;
  });

  async function signedInAs(token: string, identities: Identity[] = []) {
    const db = await openTestDb();
    await startAccount(db, { ...profile, identities }, { sendAll: false });
    kept.set('session_token', token);
    server.sessions.add(token);
    return db;
  }

  it('ends the session on the server when signing out', async () => {
    const db = await signedInAs('one');
    assert.equal(await signOut(db), 0);
    await endLeftSessions();
    assert.equal(await getAccount(db), null);
    assert.equal(server.sessions.size, 0);
    assert.equal(kept.size, 0);
  });

  it('ends a session left while the server couldn’t be reached, once it can', async () => {
    const db = await signedInAs('two');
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
    const db = await signedInAs('four');
    server.sessions.clear();
    await signOut(db);
    await endLeftSessions();
    assert.equal(kept.size, 0);
  });

  it('says when another session takes this one’s place, or none does, and only once it has', async () => {
    const heard: (string | undefined)[] = [];
    const stop = onNewSession(() => heard.push(kept.get('session_token')));
    const db = await signedInAs('sixteen', appleOnly);
    apple.answer = { user: 'apple-1' };
    server.answer = () => json(signedIn('seventeen'));
    await switchAccount(db, 'apple');
    await requestSync(db);
    assert.deepEqual(heard, ['seventeen']);
    // Ended from another phone: heard at the next sync.
    server.sessions.clear();
    await requestSync(db);
    assert.deepEqual(heard, ['seventeen', undefined]);
    const pending = await signIn(db, 'apple');
    await finishSignIn(db, pending!);
    await signOut(db, { discard: true });
    assert.deepEqual(heard, ['seventeen', undefined, 'seventeen', undefined]);
    stop();
    await endLeftSessions();
    kept.clear();
  });

  it('doesn’t sign in over an account', async () => {
    const db = await signedInAs('five');
    server.asked.length = 0;
    assert.equal(await signIn(db, 'google'), null);
    assert.equal(await signIn(db, 'apple'), null);
    assert.equal(server.asked.length, 0);
    assert.equal(apple.asked.length, 0);
    await signOut(db);
    await endLeftSessions();
  });

  it('signs in with Apple: the nonce’s hash goes to Apple, the nonce to the server, and the name until it’s taken', async () => {
    const db = await openTestDb();
    apple.answer = { user: 'apple-1', givenName: 'Sam', familyName: 'Lee' };
    // The first try doesn't reach the server: the name Apple gave once is kept for the next.
    server.reachable = false;
    await assert.rejects(signIn(db, 'apple'), TypeError);
    assert.deepEqual(JSON.parse(kept.get('apple_name')!), { user: 'apple-1', givenName: 'Sam', familyName: 'Lee' });

    server.reachable = true;
    apple.answer = { user: 'apple-1' };
    server.answer = (path) => (path === '/auth/apple' ? json(signedIn('six')) : json({}, 404));
    const pending = await signIn(db, 'apple');
    assert.deepEqual(apple.asked[1].requestedScopes, [0, 1]);
    const sent = server.bodies.at(-1) as AppleProof;
    assert.equal(sha256(sent.nonce), apple.asked[1].nonce);
    assert.equal(sent.identityToken, `token-for-${apple.asked[1].nonce}`);
    assert.notEqual(sent.nonce, (server.bodies.at(-2) as AppleProof | undefined)?.nonce);
    assert.equal(sent.givenName, 'Sam');
    assert.equal(sent.familyName, 'Lee');
    assert.equal(kept.has('apple_name'), false);
    assert.deepEqual(pending?.identities, appleOnly);

    await finishSignIn(db, pending!);
    assert.deepEqual((await getAccount(db))?.identities, appleOnly);
    kept.delete('session_token');
  });

  it('sends no name kept for another Apple ID', async () => {
    const db = await openTestDb();
    kept.set('apple_name', JSON.stringify({ user: 'someone-else', givenName: 'Al', familyName: null }));
    apple.answer = { user: 'apple-2' };
    server.answer = () => json(signedIn('seven'));
    await signIn(db, 'apple');
    assert.equal((server.bodies.at(-1) as AppleProof).givenName, null);
    kept.clear();
  });

  it('changes nothing when Apple’s sheet is backed out of', async () => {
    const db = await openTestDb();
    apple.answer = 'cancel';
    assert.equal(await signIn(db, 'apple'), null);
    assert.equal(server.asked.length, 0);
  });

  it('ends a session the Keychain kept through a reinstall, signing in again', async () => {
    const db = await openTestDb();
    kept.set('session_token', 'old');
    server.sessions.add('old');
    apple.answer = { user: 'apple-1' };
    server.answer = () => json(signedIn('new'));
    await finishSignIn(db, (await signIn(db, 'apple'))!);
    assert.equal(kept.get('session_token'), 'new');
    await endLeftSessions();
    assert.equal(server.sessions.has('old'), false);
    kept.clear();
  });

  it('adds a way in, and says when it’s another account’s', async () => {
    const db = await signedInAs('eight', appleOnly);
    const both: Identity[] = [...appleOnly, { provider: 'google', email: 'sam@gmail.com' }];
    apple.answer = { user: 'apple-1' };
    server.answer = (path) =>
      path === '/account/identities/apple'
        ? json({ profile: { ...profile, name: 'Sam L' }, identities: both })
        : json({}, 404);
    assert.equal(await linkIdentity(db, 'apple'), true);
    assert.deepEqual(await getAccount(db).then((a) => [a?.name, a?.identities]), ['Sam L', both]);

    server.answer = () => json({ error: 'In use by another account', code: 'in_use' }, 409);
    await assert.rejects(linkIdentity(db, 'apple'), (error) => error instanceof ApiError && error.code === 'in_use');
    apple.answer = 'cancel';
    assert.equal(await linkIdentity(db, 'apple'), false);
    assert.deepEqual((await getAccount(db))?.identities, both);
    kept.clear();
  });

  it('switches to the other account, ending this one’s session and taking its data', async () => {
    const db = await signedInAs('nine', appleOnly);
    await logWater(db, 250);
    apple.answer = { user: 'apple-1' };
    server.answer = () => json({ ...signedIn('ten'), data: { workouts: 3, templates: 0, weigh_ins: 0, drinks: 0 } });
    assert.equal(await switchAccount(db, 'apple'), true);
    assert.equal(kept.get('session_token'), 'ten');
    assert.equal((await localSummary(db)).drinks, 0);
    await endLeftSessions();
    assert.equal(server.sessions.has('nine'), false);
    kept.clear();
  });

  it('starts no sync with the old session while switching, and syncs with the new one after', async () => {
    const db = await signedInAs('thirteen', appleOnly);
    await logWater(db, 250);
    apple.answer = { user: 'apple-1' };
    server.answer = () => json({ ...signedIn('fourteen'), data: { workouts: 3, templates: 0, weigh_ins: 0, drinks: 0 } });
    // The interval, or the app coming back as the sheet closes, asks for a sync in the middle of it.
    onTokenRead = () => void requestSync(db);
    assert.equal(await switchAccount(db, 'apple'), true);
    await requestSync(db);
    const syncedWith = server.tokens.filter((_, i) => server.asked[i] === 'POST /sync');
    assert.ok(syncedWith.length > 0);
    assert.deepEqual(new Set(syncedWith), new Set(['fourteen']));
    kept.clear();
  });

  it('asks Apple again to delete an account with Apple on iPhone, and deletes nothing when backed out of', async () => {
    process.env.EXPO_OS = 'ios';
    const db = await signedInAs('eleven', appleOnly);
    apple.answer = 'cancel';
    assert.equal(await deleteAccount(db), false);
    assert.notEqual(await getAccount(db), null);
    assert.equal(server.asked.length, 0);

    apple.answer = { user: 'apple-1' };
    assert.equal(await deleteAccount(db), true);
    assert.deepEqual(apple.asked.at(-1)?.requestedScopes, []);
    assert.equal(server.asked.at(-1), 'DELETE /account');
    const { apple: proof } = server.bodies.at(-1) as { apple: AppleProof };
    assert.equal(sha256(proof.nonce), apple.asked.at(-1)?.nonce);
    assert.equal(await getAccount(db), null);
    assert.equal(server.sessions.has('eleven'), false);
  });

  it('deletes all the same when Apple’s sheet fails rather than is backed out of', async () => {
    process.env.EXPO_OS = 'ios';
    const db = await signedInAs('fifteen', appleOnly);
    apple.answer = 'fail';
    const warn = mock.method(console, 'warn', () => {});
    assert.equal(await deleteAccount(db), true);
    assert.equal(warn.mock.callCount(), 1);
    warn.mock.restore();
    assert.equal(server.asked.at(-1), 'DELETE /account');
    assert.equal(server.bodies.at(-1), undefined);
    assert.equal(await getAccount(db), null);
    assert.equal(server.sessions.has('fifteen'), false);
  });

  it('removes a way in after proving it, or one the account had before it, again', async () => {
    process.env.EXPO_OS = 'ios';
    const google: Identity = { provider: 'google', email: 'sam@gmail.com' };
    // Apple first, then Google: this iPhone proves Apple to remove Google.
    const db = await signedInAs('sixteen', [...appleOnly, google]);
    server.answer = (path) =>
      path === '/account/identities/google' ? json({ profile, identities: appleOnly }) : json({}, 404);
    apple.answer = 'cancel';
    assert.equal(await unlinkIdentity(db, 'google', ['apple']), false);
    assert.equal(server.asked.length, 0);

    apple.answer = { user: 'apple-1' };
    assert.equal(await unlinkIdentity(db, 'google', ['apple']), true);
    assert.equal(server.asked.at(-1), 'DELETE /account/identities/google');
    const { apple: proof } = server.bodies.at(-1) as { apple: AppleProof };
    assert.equal(sha256(proof.nonce), apple.asked.at(-1)?.nonce);
    assert.deepEqual((await getAccount(db))?.identities, appleOnly);
    kept.clear();
  });

  it('deletes without asking Apple on Android', async () => {
    process.env.EXPO_OS = 'android';
    const db = await signedInAs('twelve', [...appleOnly, { provider: 'google', email: 'sam@gmail.com' }]);
    assert.equal(await deleteAccount(db), true);
    assert.equal(apple.asked.length, 0);
    assert.equal(server.bodies.at(-1), undefined);
  });

  it('offers to add a way in the account hasn’t got, but not Google to an account with Apple', () => {
    const google: Identity = { provider: 'google', email: 'sam@gmail.com' };
    // Signed in with Apple on iPhone: Google isn't offered.
    assert.deepEqual(addable(appleOnly, ['apple', 'google']), []);
    // Signed in with Google on iPhone: Apple is.
    assert.deepEqual(addable([google], ['apple', 'google']), ['apple']);
    assert.deepEqual(addable([...appleOnly, google], ['apple', 'google']), []);
    // Android signs in with Google alone, and an account with Apple isn't offered it there either.
    assert.deepEqual(addable(appleOnly, ['google']), []);
    assert.deepEqual(addable([google], ['google']), []);
    // Before the server has listed them, after an update, there's nothing to go on.
    assert.deepEqual(addable([], ['apple', 'google']), []);
  });

  it('offers to remove a way in only while another stays that this phone can sign in with', () => {
    const google: Identity = { provider: 'google', email: 'sam@gmail.com' };
    const both = [...appleOnly, google];
    // Android signs in with Google alone: removing it would leave only Apple, which it can't use.
    assert.equal(removable(both, google, ['google']), false);
    // And Google, added after Apple, can't take Apple away; added before, it can.
    assert.equal(removable(both, appleOnly[0], ['google']), false);
    assert.equal(removable([google, ...appleOnly], appleOnly[0], ['google']), true);
    // Google stays while Apple is there: it's never offered to an account with Apple again.
    assert.equal(removable(both, appleOnly[0], ['apple']), false);
    assert.equal(removable(both, google, ['apple']), false);
    assert.equal(removable(both, google, ['apple', 'google']), false);
    assert.equal(removable([google, ...appleOnly], google, ['apple', 'google']), false);
    assert.equal(removable(appleOnly, appleOnly[0], ['apple', 'google']), false);
  });

  it('proves the way in going when it can, or else one the account had before it', () => {
    const google: Identity = { provider: 'google', email: 'sam@gmail.com' };
    const both = [...appleOnly, google];
    assert.equal(proverFor(both, google, ['apple', 'google']), 'google');
    assert.equal(proverFor(both, google, ['apple']), 'apple');
    assert.equal(proverFor(both, appleOnly[0], ['google']), null);
    assert.equal(proverFor([google, ...appleOnly], appleOnly[0], ['google']), 'google');
  });

  it('withdraws Google’s grant from the Google account the account was signed in with', () => {
    const account = {
      email: 'sam@example.com',
      identities: [...appleOnly, { provider: 'google' as const, email: 'sam@gmail.com' }],
    };
    assert.equal(googleEmailToRevoke(account, ['google'], 'android'), 'sam@gmail.com');
    assert.equal(googleEmailToRevoke({ ...account, identities: appleOnly }, ['apple', 'google'], 'ios'), undefined);
    // Signed in before the server listed them: on Android that was Google.
    assert.equal(googleEmailToRevoke({ ...account, identities: [] }, ['google'], 'android'), 'sam@example.com');
    assert.equal(googleEmailToRevoke({ ...account, identities: [] }, ['apple', 'google'], 'ios'), undefined);
    // An iPhone without Google's client has nothing of Google's to withdraw.
    assert.equal(googleEmailToRevoke(account, ['apple'], 'ios'), undefined);
  });
});
