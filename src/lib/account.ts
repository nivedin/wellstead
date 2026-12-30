import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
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
  keepOneWeek,
  localSummary,
  restoreFromAccount,
  setAccountDetails,
  startAccount,
  sync,
  type Account,
  type Send,
} from '@/db/sync';
import type { Db } from '@/db/types';

import { orBack } from './in-front';
import {
  hasData,
  isAppleProof,
  type AccountResponse,
  type AppleProof,
  type DataSummary,
  type DeleteAccountRequest,
  type ErrorCode,
  type GoogleProof,
  type Identity,
  type Provider,
  type SignInResponse,
  type SyncResponse,
  type UnlinkRequest,
} from './sync-protocol';

/** The server in `server/`, and the Google Cloud Web client whose sign-ins it accepts. */
const API_URL: string = 'https://dailygoals-api.nivedinp.workers.dev';
const GOOGLE_WEB_CLIENT_ID: string = '639667856054-uh6qr8f8ofmsgspnu1104mk5lt01ml7k.apps.googleusercontent.com';

/** The pages in `server/public`, which the stores link to as well. */
export const legal = { terms: `${API_URL}/terms`, privacy: `${API_URL}/privacy`, support: `${API_URL}/support` };

/** The iOS client from Google Cloud for com.nivedin.dailygoals. Google stays hidden on iPhone while it's empty. */
export const GOOGLE_IOS_CLIENT_ID: string = '639667856054-an8k1qo986b8ffvvu0j6n75adg3h5q6a.apps.googleusercontent.com';

/** What this phone can sign in with, in the order it offers them. */
export const signInProviders: Provider[] =
  API_URL === ''
    ? []
    : process.env.EXPO_OS === 'ios'
      ? GOOGLE_IOS_CLIENT_ID && GOOGLE_WEB_CLIENT_ID
        ? ['apple', 'google']
        : ['apple']
      : process.env.EXPO_OS === 'android' && GOOGLE_WEB_CLIENT_ID
        ? ['google']
        : [];

export const canSignIn = signInProviders.length > 0;

const TOKEN = 'session_token';

/** Kept on this device only, and readable once it has been unlocked after a restart. Android ignores it. */
const stored: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code?: ErrorCode,
  ) {
    super(`Server answered ${status}`);
  }
}

async function call<T>(
  path: string,
  init: { method?: string; token?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), init.timeoutMs ?? 30_000);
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
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { code?: ErrorCode } | null;
      throw new ApiError(response.status, body?.code);
    }
    return (response.status === 204 ? null : await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

/** A request as the signed-in account; an `ApiError` of 401 when there's none. */
export async function callAsAccount<T>(path: string, body: unknown, timeoutMs?: number): Promise<T> {
  const token = await SecureStore.getItemAsync(TOKEN);
  if (!token) throw new ApiError(401);
  return call<T>(path, { token, body, timeoutMs });
}

/** A GET as the signed-in account; an `ApiError` of 401 when there's none. */
export async function getAsAccount<T>(path: string): Promise<T> {
  const token = await SecureStore.getItemAsync(TOKEN);
  if (!token) throw new ApiError(401);
  return call<T>(path, { method: 'GET', token });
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

const sessionHeard = new Set<() => void>();

/** Calls `listener` each time this phone's session ends or gives way to another account's, once it has. */
export function onNewSession(listener: () => void): () => void {
  sessionHeard.add(listener);
  return () => sessionHeard.delete(listener);
}
function newSession() {
  // Whatever the last one was waiting for isn't coming.
  if (state.restoring) setState({ ...state, restoring: false });
  sessionHeard.forEach((listener) => listener());
}

/** A sign-in the server has accepted, waiting on what to keep. */
export type PendingSignIn = SignInResponse & { local: DataSummary };

/** Which data stays when both this phone and the account have some. */
export type Keep = 'phone' | 'account' | 'both';

/** When only one side has data there's nothing to choose. */
export function needsChoice(pending: PendingSignIn): boolean {
  return hasData(pending.local) && hasData(pending.data);
}

/**
 * Shows the provider's sheet, then signs in to the server. Null when the person backs out, and
 * when this phone is signed in already: a second session would take the place of one never ended.
 */
export async function signIn(db: Db, provider: Provider): Promise<PendingSignIn | null> {
  if (await getAccount(db)) return null;
  const proof = await prove(provider, SIGN_IN_SCOPES);
  if (!proof) return null;
  const result = await call<SignInResponse>(`/auth/${provider}`, { body: proof });
  if (provider === 'apple') await SecureStore.deleteItemAsync(APPLE_NAME);
  return { ...result, identities: result.identities ?? [], local: await localSummary(db) };
}

/**
 * Signs in to the account `provider`'s sheet proves, in place of this one, whose session ends. That
 * account's data takes the place of this phone's, which has gone to this one already, or is let go.
 * For adding a way in that turned out to be another account's. False when the person backs out.
 */
export async function switchAccount(db: Db, provider: Provider): Promise<boolean> {
  const proof = await prove(provider, SIGN_IN_SCOPES);
  if (!proof) return false;
  const result = await call<SignInResponse>(`/auth/${provider}`, { body: proof });
  if (provider === 'apple') await SecureStore.deleteItemAsync(APPLE_NAME);
  // No sync starts until the other account's session is in place, and one still out finishes first: with
  // this account's session, it would bring this account's rows and cursor into the other's.
  switching = true;
  try {
    await running;
    // This account's session is left as a stale one is, in `finishSignIn`.
    await finishSignIn(db, { ...result, identities: result.identities ?? [], local: await localSummary(db) }, 'account');
  } finally {
    switching = false;
  }
  void requestSync(db);
  return true;
}

/**
 * Adds another way into the signed-in account, after its sheet. False when the person backs out.
 * Throws an `ApiError` with `code` 'in_use' when it's another account's, which has data.
 */
export async function linkIdentity(db: Db, provider: Provider): Promise<boolean> {
  const token = await SecureStore.getItemAsync(TOKEN);
  if (!token) throw new ApiError(401);
  const proof = await prove(provider, SIGN_IN_SCOPES);
  if (!proof) return false;
  const account = await call<AccountResponse>(`/account/identities/${provider}`, { token, body: proof });
  if (provider === 'apple') await SecureStore.deleteItemAsync(APPLE_NAME);
  await setAccountDetails(db, account);
  return true;
}

/**
 * Takes a way into the account away, after proving one again with its sheet (see `proverFor`). False
 * when the person backs out. The server refuses the last one.
 */
export async function unlinkIdentity(db: Db, provider: Provider, providers = signInProviders): Promise<boolean> {
  const token = await SecureStore.getItemAsync(TOKEN);
  if (!token) throw new ApiError(401);
  const identities = (await getAccount(db))?.identities ?? [];
  const removed = identities.find((identity) => identity.provider === provider);
  const by = removed ? proverFor(identities, removed, providers) : null;
  if (!removed || !by) throw new ApiError(403, 'not_allowed');
  let body: UnlinkRequest;
  if (by === 'apple') {
    const apple = await appleProof([]);
    if (!apple) return false;
    body = { apple };
  } else {
    const google = await googleProof();
    if (!google) return false;
    body = { google };
  }
  const account = await call<AccountResponse>(`/account/identities/${provider}`, { method: 'DELETE', token, body });
  await setAccountDetails(db, account);
  if (provider === 'google') await forgetGoogle(removed.email || undefined);
  return true;
}

/** Brings the profile and the ways into the account up to date. Quiet on failure: syncing deals with 401s. */
export async function refreshAccount(db: Db): Promise<void> {
  const token = await SecureStore.getItemAsync(TOKEN);
  if (!token) return;
  try {
    await setAccountDetails(db, await call<AccountResponse>('/account', { method: 'GET', token }));
  } catch {
    // Tried again the next time Settings opens.
  }
}

/**
 * What this phone proves to take `identity` off: itself, or one the account had before it (`identities`
 * are oldest first), as the server takes no other. Null when it can't.
 */
export function proverFor(identities: Identity[], identity: Identity, providers: Provider[]): Provider | null {
  if (providers.includes(identity.provider)) return identity.provider;
  const at = identities.findIndex((other) => other.provider === identity.provider);
  return identities.slice(0, Math.max(at, 0)).find((other) => providers.includes(other.provider))?.provider ?? null;
}

/**
 * The ways in this phone offers to add to an account with `identities`: those it signs in with that the
 * account hasn't got, but never Google for an account with Apple. None before the server has listed them.
 */
export function addable(identities: Identity[], providers: Provider[]): Provider[] {
  const linked = new Set(identities.map((identity) => identity.provider));
  if (linked.size === 0) return [];
  return providers.filter((provider) => !linked.has(provider) && !(provider === 'google' && linked.has('apple')));
}

/**
 * Whether `identity` can be taken off this phone: it can prove what the server asks (`proverFor`), and
 * one of the others is one this phone signs in with, so it's never left unable to sign back in.
 */
export function removable(identities: Identity[], identity: Identity, providers: Provider[]): boolean {
  // Google isn't offered again to an account with Apple (`addable`), so it can't go either.
  if (identity.provider === 'google' && identities.some((other) => other.provider === 'apple')) return false;
  return (
    identities.some((other) => other.provider !== identity.provider && providers.includes(other.provider)) &&
    proverFor(identities, identity, providers) !== null
  );
}

/**
 * The Google account whose grant goes with the account. An account signed in before the server
 * listed identities has none listed until Settings refreshes it: on Android that was Google's.
 */
export function googleEmailToRevoke(
  account: Pick<Account, 'email' | 'identities'>,
  providers: Provider[],
  platform: string | undefined,
): string | undefined {
  if (!providers.includes('google')) return undefined;
  const google = account.identities.find((identity) => identity.provider === 'google');
  if (google) return google.email || undefined;
  if (platform === 'android' && account.identities.length === 0) return account.email || undefined;
  return undefined;
}

const SIGN_IN_SCOPES = [
  AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
  AppleAuthentication.AppleAuthenticationScope.EMAIL,
];

function prove(provider: Provider, scopes: AppleAuthentication.AppleAuthenticationScope[]) {
  return provider === 'apple' ? appleProof(scopes) : googleProof();
}

function configureGoogle() {
  GoogleOneTapSignIn.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID || null });
}

/** Kept once a Google sign-in here is over: the next may be with another account. */
const ANY_GOOGLE = 'google_any';

/** Google's sheet. Null when the person backs out. */
async function googleProof(): Promise<GoogleProof | null> {
  configureGoogle();
  await GoogleOneTapSignIn.checkPlayServices();
  // On a phone new to the app, an account that has used it before signs straight in. Android's sheet for that offers no
  // other, so after a sign-out here it's the one with every account on the phone.
  const any = (await SecureStore.getItemAsync(ANY_GOOGLE)) !== null;
  let response = await orBack(any ? GoogleOneTapSignIn.createAccount() : GoogleOneTapSignIn.signIn(), null);
  if (!any && response && isNoSavedCredentialFoundResponse(response))
    response = await orBack(GoogleOneTapSignIn.createAccount(), null);
  if (response && isNoSavedCredentialFoundResponse(response))
    response = await orBack(GoogleOneTapSignIn.presentExplicitSignIn(), null);
  if (!response || !isSuccessResponse(response)) return null;
  await SecureStore.deleteItemAsync(ANY_GOOGLE);
  return { idToken: response.data.idToken };
}

/**
 * Apple's name for someone, from their first sign-in: Apple gives it that once, so it's kept until
 * the server has it. `user` is Apple's id for them.
 */
const APPLE_NAME = 'apple_name';
type AppleName = { user: string; givenName: string | null; familyName: string | null };

/** At most what the server takes of a name. */
const nameText = (part: string | null | undefined) => part?.trim().slice(0, 100) || null;

/**
 * Apple's sheet, asking for `scopes`. Null when the person backs out. Apple gets the SHA-256 of a
 * new random nonce and the server the nonce itself, so the token it checks was made for this request.
 */
async function appleProof(scopes: AppleAuthentication.AppleAuthenticationScope[]): Promise<AppleProof | null> {
  const nonce = Array.from(Crypto.getRandomBytes(32), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({ requestedScopes: scopes, nonce: hashed });
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ERR_REQUEST_CANCELED') return null;
    throw error;
  }
  const givenName = nameText(credential.fullName?.givenName);
  const familyName = nameText(credential.fullName?.familyName);
  if (givenName || familyName) {
    const name: AppleName = { user: credential.user, givenName, familyName };
    await SecureStore.setItemAsync(APPLE_NAME, JSON.stringify(name), stored);
  }
  const kept = await keptAppleName(credential.user);
  const proof: AppleProof = {
    identityToken: credential.identityToken ?? '',
    authorizationCode: credential.authorizationCode || null,
    nonce,
    givenName: kept?.givenName ?? null,
    familyName: kept?.familyName ?? null,
  };
  if (!isAppleProof(proof)) throw new Error('Apple’s sign-in came back incomplete');
  return proof;
}

async function keptAppleName(user: string): Promise<AppleName | null> {
  try {
    const name = JSON.parse((await SecureStore.getItemAsync(APPLE_NAME)) ?? 'null') as AppleName | null;
    return name?.user === user ? name : null;
  } catch {
    return null;
  }
}

/**
 * Finishes a sign-in, keeping what `keep` says. Without it the account's data is kept when it has
 * any, and this phone's goes to it when it has none.
 * Keeping the account's alone doesn't wait for it: see `useSyncState().restoring`.
 */
export async function finishSignIn(db: Db, pending: PendingSignIn, keep?: Keep): Promise<void> {
  const { token } = pending;
  const profile = { ...pending.profile, identities: pending.identities };
  const choice: Keep = keep ?? (hasData(pending.data) ? 'account' : 'both');
  // A session the Keychain kept through a reinstall, which this phone has no other way to end.
  const stale = await SecureStore.getItemAsync(TOKEN);
  if (stale && stale !== token) await leaveSession(stale);
  if (choice === 'account') {
    // Signed in at once, and nobody waits: the sync below brings the account's data as the app is used.
    await SecureStore.setItemAsync(TOKEN, token, stored);
    newSession();
    await restoreFromAccount(db, profile);
    setState({ ...state, restoring: true });
  } else {
    if (choice === 'phone') await call('/data', { method: 'DELETE', token });
    // Both sides have data, and it's all staying: not twice, where they hold the same workouts, and one week's plan.
    else if (needsChoice(pending)) {
      const { rows } = await fetchAll(sender(token));
      await dropCopies(db, rows);
      await keepOneWeek(db, rows);
    }
    await SecureStore.setItemAsync(TOKEN, token, stored);
    newSession();
    await startAccount(db, profile, { sendAll: true });
  }
  requestSync(db);
}

/** Lets go of a sign-in that wasn't finished. */
export function abandonSignIn(pending: PendingSignIn): void {
  leaveSession(pending.token)
    .then(endLeftSessions)
    .catch(() => {});
  void forgetGoogle();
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
  newSession();
  // Neither holds the phone up: ending the session on the server, and Google's.
  void endLeftSessions();
  await forgetGoogle();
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
    if (left.length > 0) await SecureStore.setItemAsync(LEFT, JSON.stringify(left), stored);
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

/**
 * Removes the account and everything the server holds. This phone keeps its data. Throws offline.
 * On iPhone an account with Apple asks Apple once more, so the server can withdraw Apple's grant:
 * false, with nothing deleted, when the person backs out of that. When Apple's sheet fails instead,
 * deleting goes ahead, and the server withdraws the grant it holds.
 */
export async function deleteAccount(db: Db): Promise<boolean> {
  const token = await SecureStore.getItemAsync(TOKEN);
  const account = await getAccount(db);
  let body: DeleteAccountRequest | undefined;
  if (process.env.EXPO_OS === 'ios' && account?.identities.some((identity) => identity.provider === 'apple')) {
    let apple: AppleProof | null | undefined;
    try {
      apple = await appleProof([]);
    } catch (error) {
      console.warn('Deleting without Apple’s proof', error);
    }
    if (apple === null) return false;
    if (apple) body = { apple };
  }
  if (token) await call('/account', { method: 'DELETE', token, body });
  await endAccount(db, { keepData: true });
  await SecureStore.deleteItemAsync(TOKEN);
  newSession();
  await forgetGoogle(account ? googleEmailToRevoke(account, signInProviders, process.env.EXPO_OS) : undefined);
  return true;
}

/**
 * Clears Google's own sign-in, and with `revoke`, removes the app from that Google account. Those are native calls that
 * can wait on the system, so nothing waits on them: only on what the next sign-in goes by.
 */
async function forgetGoogle(revoke?: string): Promise<void> {
  if (!signInProviders.includes('google')) return;
  await SecureStore.setItemAsync(ANY_GOOGLE, 'yes', stored).catch(() => {});
  void (async () => {
    configureGoogle();
    if (!revoke) return;
    // iOS revokes only for a signed-in user, and after a relaunch there's none until it's restored,
    // which Google does without showing anything.
    if (process.env.EXPO_OS === 'ios') await GoogleOneTapSignIn.signIn();
    await GoogleOneTapSignIn.revokeAccess(revoke);
  })()
    .catch(() => {})
    .finally(() => GoogleOneTapSignIn.signOut().catch(() => {}));
}

// One sync at a time. Asking while one runs runs another straight after, for what changed meanwhile.
let running: Promise<void> | null = null;
let again = false;
// While `switchAccount` puts another account's session in place, none starts.
let switching = false;
let state = { syncing: false, failed: false, restoring: false };
const listeners = new Set<() => void>();

function setState(next: typeof state) {
  state = next;
  listeners.forEach((listener) => listener());
}

/**
 * Syncs now. Resolves when done, failed or not: a failure is retried on the next request. Does nothing
 * while switching accounts, which syncs once it's done.
 */
export function requestSync(db: Db): Promise<void> {
  if (switching) return Promise.resolve();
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
    // One that failed hasn't brought the account's data yet: the next goes on with it.
    setState({ syncing: false, failed: !ok, restoring: state.restoring && !ok });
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
      newSession();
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
