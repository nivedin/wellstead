import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import {
  GoogleOneTapSignIn,
  isNoSavedCredentialFoundResponse,
  isSuccessResponse,
} from 'react-native-nitro-google-signin';

import {
  countUnsent,
  dropCopies,
  endAccount,
  fetchAll,
  getAccount,
  localSummary,
  restoreFromAccount,
  startAccount,
  sync,
  type Send,
} from '@/db/sync';
import type { Db } from '@/db/types';

import { hasData, type DataSummary, type SignInResponse, type SyncResponse } from './sync-protocol';

/** The server in `server/`, and the Google Cloud Web client whose sign-ins it accepts. */
const API_URL: string = 'https://dailygoals-api.nivedinp.workers.dev';
const GOOGLE_WEB_CLIENT_ID: string = '639667856054-uh6qr8f8ofmsgspnu1104mk5lt01ml7k.apps.googleusercontent.com';

/** The pages in `server/public`, which the stores link to as well. */
export const legal = { terms: `${API_URL}/terms`, privacy: `${API_URL}/privacy` };

/** iOS waits for an Apple developer account and its own Google client. */
export const canSignIn = API_URL !== '' && GOOGLE_WEB_CLIENT_ID !== '' && process.env.EXPO_OS === 'android';

const TOKEN = 'session_token';

class ApiError extends Error {
  constructor(readonly status: number) {
    super(`Server answered ${status}`);
  }
}

async function call<T>(path: string, init: { method?: string; token?: string; body?: unknown } = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(API_URL + path, {
      method: init.method ?? 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(init.token && { Authorization: `Bearer ${init.token}` }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
    if (!response.ok) throw new ApiError(response.status);
    return (response.status === 204 ? null : await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

const sender =
  (token: string): Send =>
  (request) =>
    call<SyncResponse>('/sync', { token, body: request });

/** What went wrong signing in, or doing what `otherwise` speaks for, in a few words. */
export function signInError(error: unknown, otherwise = 'Couldn’t sign in. Try again.'): string {
  const offline = error instanceof TypeError || (error instanceof Error && error.name === 'AbortError');
  return offline ? 'No internet connection' : otherwise;
}

/** A Google sign-in the server has accepted, waiting on what to keep. */
export type PendingSignIn = SignInResponse & { local: DataSummary };

/** Which data stays when both this phone and the account have some. */
export type Keep = 'phone' | 'account' | 'both';

/** When only one side has data there's nothing to choose. */
export function needsChoice(pending: PendingSignIn): boolean {
  return hasData(pending.local) && hasData(pending.data);
}

/**
 * Shows Google's account sheet, then signs in to the server. Null when the person backs out, and
 * when this phone is signed in already: a second session would take the place of one never ended.
 */
export async function signInWithGoogle(db: Db): Promise<PendingSignIn | null> {
  if (await getAccount(db)) return null;
  GoogleOneTapSignIn.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
  await GoogleOneTapSignIn.checkPlayServices();
  // An account used here before signs straight in; otherwise every account on the phone is offered.
  let response = await GoogleOneTapSignIn.signIn();
  if (isNoSavedCredentialFoundResponse(response)) response = await GoogleOneTapSignIn.createAccount();
  if (isNoSavedCredentialFoundResponse(response)) response = await GoogleOneTapSignIn.presentExplicitSignIn();
  if (!isSuccessResponse(response)) return null;

  const result = await call<SignInResponse>('/auth/google', { body: { idToken: response.data.idToken } });
  return { ...result, local: await localSummary(db) };
}

/**
 * Finishes a sign-in, keeping what `keep` says. Without it the account's data is kept when it has
 * any, and this phone's goes to it when it has none.
 * Keeping the account's alone doesn't wait for it: see `useSyncState().restoring`.
 */
export async function finishSignIn(db: Db, pending: PendingSignIn, keep?: Keep): Promise<void> {
  const { token, profile } = pending;
  const choice: Keep = keep ?? (hasData(pending.data) ? 'account' : 'both');
  if (choice === 'account') {
    // Signed in at once, and nobody waits: the sync below brings the account's data as the app is used.
    await SecureStore.setItemAsync(TOKEN, token);
    await restoreFromAccount(db, profile);
    setState({ ...state, restoring: true });
  } else {
    if (choice === 'phone') await call('/data', { method: 'DELETE', token });
    // Both sides have data, and it's all staying: not twice, where they hold the same workouts.
    else if (needsChoice(pending)) await dropCopies(db, (await fetchAll(sender(token))).rows);
    await SecureStore.setItemAsync(TOKEN, token);
    await startAccount(db, profile, { sendAll: true });
  }
  requestSync(db);
}

/** Lets go of a sign-in that wasn't finished. */
export function abandonSignIn(pending: PendingSignIn): void {
  leaveSession(pending.token)
    .then(endLeftSessions)
    .catch(() => {});
  forgetGoogle();
}

/**
 * Sends what's left, then signs out and clears this phone. Returns the number of changes that
 * couldn't be sent instead, unless `discard`.
 *
 * With `everywhere`, the account's sessions on every other phone end too: each finds itself signed
 * out at its next sync, and keeps its data. That's the server's to do, so it throws when the server
 * can't be reached, and this phone stays signed in to try again.
 */
export async function signOut(db: Db, { discard = false, everywhere = false } = {}): Promise<number> {
  if ((await countUnsent(db)) > 0) await requestSync(db);
  const unsent = await countUnsent(db);
  if (unsent > 0 && !discard) return unsent;

  const token = await SecureStore.getItemAsync(TOKEN);
  if (everywhere && token) {
    await call('/auth/sign-out/all', { token }).catch((error) => {
      // Already ended, by another phone doing the same: there's nothing left to end.
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    });
  }
  // Noted before it's let go of: a server that can't be reached now hears of it later.
  if (token && !everywhere) await leaveSession(token);
  await endAccount(db, { keepData: false });
  await SecureStore.deleteItemAsync(TOKEN);
  // Neither holds the phone up: ending the session on the server, and Google's.
  void endLeftSessions();
  forgetGoogle();
  return 0;
}

/** Sessions this phone has left that the server hasn't heard are over, as a JSON list of tokens. */
const LEFT = 'sessions_left';
/** As many as the server keeps for an account. */
const LEFT_LIMIT = 20;

async function leftSessions(): Promise<string[]> {
  try {
    const list: unknown = JSON.parse((await SecureStore.getItemAsync(LEFT)) ?? '[]');
    return Array.isArray(list) ? list.filter((token) => typeof token === 'string') : [];
  } catch {
    return [];
  }
}

// One change to the list at a time, as each reads it and writes it back.
let listed: Promise<void> = Promise.resolve();

function changeLeft(change: (left: string[]) => string[]): Promise<void> {
  const done = listed.then(async () => {
    const left = change(await leftSessions());
    if (left.length > 0) await SecureStore.setItemAsync(LEFT, JSON.stringify(left));
    else await SecureStore.deleteItemAsync(LEFT);
  });
  listed = done.catch(() => {});
  return done;
}

const leaveSession = (token: string) =>
  changeLeft((left) => [...left.filter((t) => t !== token), token].slice(-LEFT_LIMIT));

let ending: Promise<void> = Promise.resolve();

/**
 * Tells the server of each session this phone has left. One it can't tell stays for the next time:
 * on opening the app, and when the connection comes back.
 */
export function endLeftSessions(): Promise<void> {
  ending = ending
    .then(async () => {
      for (const token of await leftSessions()) {
        try {
          await call('/auth/sign-out', { token });
        } catch (error) {
          // Ended already is ended. Anything else, the server hasn't heard.
          if (!(error instanceof ApiError && error.status === 401)) continue;
        }
        await changeLeft((left) => left.filter((t) => t !== token));
      }
    })
    .catch(() => {});
  return ending;
}

/** Removes the account and everything the server holds. This phone keeps its data. Throws offline. */
export async function deleteAccount(db: Db): Promise<void> {
  const token = await SecureStore.getItemAsync(TOKEN);
  const account = await getAccount(db);
  if (token) await call('/account', { method: 'DELETE', token });
  await endAccount(db, { keepData: true });
  await SecureStore.deleteItemAsync(TOKEN);
  forgetGoogle(account?.email);
}

/**
 * Clears Google's own sign-in, and with `revoke`, removes the app from that Google account. Native
 * calls that can wait on the system, so nothing waits on them.
 */
function forgetGoogle(revoke?: string) {
  (revoke ? GoogleOneTapSignIn.revokeAccess(revoke) : Promise.resolve())
    .catch(() => {})
    .finally(() => GoogleOneTapSignIn.signOut().catch(() => {}));
}

// One sync at a time. Asking while one runs runs another straight after, for what changed meanwhile.
let running: Promise<void> | null = null;
let again = false;
let state = { syncing: false, failed: false, restoring: false };
const listeners = new Set<() => void>();

function setState(next: typeof state) {
  state = next;
  listeners.forEach((listener) => listener());
}

/** Syncs now. Resolves when done, failed or not: a failure is retried on the next request. */
export function requestSync(db: Db): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    setState({ ...state, syncing: true });
    let ok = true;
    do {
      again = false;
      ok = await syncOnce(db);
    } while (ok && (again || (await countUnsent(db)) > 0));
    setState({ syncing: false, failed: !ok, restoring: false });
  })().finally(() => {
    running = null;
  });
  return running;
}

async function syncOnce(db: Db): Promise<boolean> {
  const token = await SecureStore.getItemAsync(TOKEN);
  const account = await getAccount(db);
  if (!account) return true;
  // Restored from a backup, which carries the database but not the secure store: signed out, data kept.
  if (!token) {
    await endAccount(db, { keepData: true });
    return true;
  }
  try {
    await sync(db, sender(token));
    return true;
  } catch (error) {
    // Signed out everywhere, or the account deleted, from another phone: this one keeps what it has.
    if (error instanceof ApiError && error.status === 401) {
      await endAccount(db, { keepData: true });
      await SecureStore.deleteItemAsync(TOKEN);
      // Signed out as Sign Out leaves it: the next sign-in asks which Google account.
      forgetGoogle();
      return true;
    }
    return false;
  }
}

/**
 * Whether a sync is running, whether the last one failed, and whether this one is bringing an
 * account's data to a phone that has just signed in.
 */
export function useSyncState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}
