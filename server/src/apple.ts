import { importPKCS8, SignJWT, type JWTVerifyGetKey } from 'jose';

import type { AppleProof } from '../../src/lib/sync-protocol';

import { needsRefreshToken, saveRefreshToken, useNonce, type Db } from './accounts';
import { verifyApple } from './proof';

/**
 * Apple's refresh tokens: exchanged from a sign-in's code, kept on the identity, and revoked when the
 * account is deleted or Apple is removed from it, so the app leaves the person's Apple Account.
 *
 * Nothing here throws or awaits on a person's behalf: routes run it in `waitUntil`. Logs carry fixed
 * text, Apple's HTTP status and account ids, never a code, token, form or Apple's answer.
 */

/** Worker secrets, from the Sign in with Apple key. Not yet set while any is missing. */
export type AppleSecrets = { APPLE_TEAM_ID?: string; APPLE_KEY_ID?: string; APPLE_PRIVATE_KEY?: string };
export type AppleConfig = { teamId: string; keyId: string; privateKey: string; clientId: string };

type Fetcher = typeof fetch;
type Options = { fetcher?: Fetcher; now?: number; account?: string };

const APPLE = 'https://appleid.apple.com';

/** Null while any secret is missing. */
export function appleConfig(env: AppleSecrets & { APPLE_CLIENT_ID: string }): AppleConfig | null {
  const { APPLE_TEAM_ID: teamId, APPLE_KEY_ID: keyId, APPLE_PRIVATE_KEY: privateKey, APPLE_CLIENT_ID: clientId } = env;
  if (!teamId || !keyId || !privateKey || !clientId) return null;
  return { teamId, keyId, privateKey, clientId };
}

/** What Apple takes in place of a password: a JWT signed with the .p8 key, good for five minutes. */
export async function clientSecret(config: AppleConfig, now: number): Promise<string> {
  // A key pasted with its line breaks written out as \n still reads.
  const key = await importPKCS8(config.privateKey.replace(/\\n/g, '\n').trim(), 'ES256');
  const seconds = Math.floor(now / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: config.keyId })
    .setIssuer(config.teamId)
    .setIssuedAt(seconds)
    .setExpirationTime(seconds + 5 * 60)
    .setAudience(APPLE)
    .setSubject(config.clientId)
    .sign(key);
}

/** Posts `form` with a fresh client secret. The response, or null with the reason logged. */
async function post(
  config: AppleConfig,
  path: string,
  form: Record<string, string>,
  what: string,
  { fetcher = fetch, now = Date.now(), account }: Options,
): Promise<Response | null> {
  const about = account ? ` (account ${account})` : '';
  let secret;
  try {
    secret = await clientSecret(config, now);
  } catch {
    console.error(`Apple key unusable${about}`);
    return null;
  }
  try {
    const response = await fetcher(`${APPLE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: config.clientId, client_secret: secret, ...form }),
    });
    if (!response.ok) {
      console.error(`${what} failed: ${response.status}${about}`);
      return null;
    }
    return response;
  } catch {
    console.error(`${what} failed: no answer${about}`);
    return null;
  }
}

/** Swaps a sign-in's authorization code for a refresh token. Null when Apple gives none. Never throws. */
export async function exchangeCode(config: AppleConfig, code: string, options: Options = {}): Promise<string | null> {
  const response = await post(
    config,
    '/auth/token',
    { code, grant_type: 'authorization_code' },
    'Apple token exchange',
    options,
  );
  if (!response) return null;
  try {
    const { refresh_token } = (await response.json()) as { refresh_token?: unknown };
    if (typeof refresh_token === 'string' && refresh_token) return refresh_token;
  } catch {
    // Read as giving none.
  }
  console.error('Apple token exchange gave no refresh token');
  return null;
}

/** Withdraws the app's access that `refreshToken` stands for. Whether Apple answered 200. Never throws. */
export async function revoke(config: AppleConfig, refreshToken: string, options: Options = {}): Promise<boolean> {
  const response = await post(
    config,
    '/auth/revoke',
    { token: refreshToken, token_type_hint: 'refresh_token' },
    'Apple revocation',
    options,
  );
  if (response) console.log(`Apple access revoked${options.account ? ` (account ${options.account})` : ''}`);
  return response !== null;
}

/**
 * After an Apple sign-in or link that sent a code: exchanges it when the identity has no token yet or an
 * old one, and keeps the result. When the identity went meanwhile, the new token is revoked at once.
 */
export async function storeAppleToken(
  db: Db,
  config: AppleConfig | null,
  subject: string,
  code: string,
  options: Options = {},
): Promise<void> {
  try {
    if (!config) {
      console.log('Apple token exchange skipped: secrets not set');
      return;
    }
    const now = options.now ?? Date.now();
    if (!(await needsRefreshToken(db, subject, now))) return;
    const token = await exchangeCode(config, code, options);
    if (!token) return;
    if (!(await saveRefreshToken(db, subject, token, now))) await revoke(config, token, options);
  } catch {
    console.error('Apple token not kept');
  }
}

/**
 * The code of an Apple proof sent with Delete Account, when it's valid and unused. Deletion never fails
 * on it: the session already says who this is. Its code is withdrawn even when the Apple Account on that
 * iPhone isn't the account's own, as the sheet has just granted the app to that one too.
 */
export async function codeForDeletion(
  db: Db,
  accountId: string,
  proof: AppleProof | undefined,
  keys: JWTVerifyGetKey,
  clientId: string,
  now: number,
): Promise<string | null> {
  if (!proof) return null;
  const proven = await verifyApple(proof, keys, clientId, now).catch(() => null);
  const fresh = proven !== null && (await useNonce(db, proven.nonceHash, proven.usableUntil, now));
  if (!fresh || !proven.authorizationCode) {
    console.log(`Apple proof at deletion ignored (account ${accountId})`);
    return null;
  }
  return proven.authorizationCode;
}

/**
 * After an account with Apple is deleted, or Apple is removed from one: revokes the token a fresh code
 * gives, and the stored one if it differs. Without the secrets, the deletion or removal has gone ahead
 * and the skip is logged.
 */
export async function revokeAtDeletion(
  config: AppleConfig | null,
  account: string,
  stored: string | null,
  freshCode: string | null,
  options: Options = {},
): Promise<void> {
  try {
    if (!config) {
      console.log(`Apple revocation skipped: secrets not set (account ${account})`);
      return;
    }
    const withAccount = { ...options, account };
    const fresh = freshCode ? await exchangeCode(config, freshCode, withAccount) : null;
    if (fresh) await revoke(config, fresh, withAccount);
    if (stored && stored !== fresh) await revoke(config, stored, withAccount);
    if (!fresh && !stored) console.log(`Apple revocation skipped: no refresh token (account ${account})`);
  } catch {
    console.error(`Apple revocation not done (account ${account})`);
  }
}
