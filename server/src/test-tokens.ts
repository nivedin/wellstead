/// <reference types="node" />
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWTPayload } from 'jose';

import type { AppleProof } from '../../src/lib/sync-protocol';

import type { Proven } from './proof';
import { sha256Hex } from './proof';

/** Tokens signed with keys made here, standing in for Apple's and Google's. Tests only. */

export const NOW = Date.UTC(2026, 10, 19, 12, 0, 0);
export const SECONDS = Math.floor(NOW / 1000);
export const APPLE_CLIENT = 'com.nivedin.dailygoals';
export const GOOGLE_CLIENT = 'web-client.apps.googleusercontent.com';

async function pair(kid: string) {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
  return { kid, privateKey, jwk: { ...(await exportJWK(publicKey)), kid, alg: 'RS256', use: 'sig' } };
}

export const appleKey = await pair('apple-1');
export const googleKey = await pair('google-1');
/** A key the provider never published. */
export const strangerKey = await pair('apple-1');

export const appleKeys = createLocalJWKSet({ keys: [appleKey.jwk] });
export const googleKeys = createLocalJWKSet({ keys: [googleKey.jwk] });

export async function sign(claims: JWTPayload, key: { kid: string; privateKey: CryptoKey } = appleKey): Promise<string> {
  return new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: key.kid }).sign(key.privateKey);
}

export const RAW_NONCE = 'raw-nonce-0123456789abcdefghij';
export const NONCE_HASH = await sha256Hex(RAW_NONCE);

/** Claims as Apple gives them on a sign-in made at NOW. */
export const appleClaims = (overrides: JWTPayload = {}): JWTPayload => ({
  iss: 'https://appleid.apple.com',
  aud: APPLE_CLIENT,
  sub: '001234.apple-subject.0001',
  iat: SECONDS,
  exp: SECONDS + 600,
  nonce: NONCE_HASH,
  email: 'x9k@privaterelay.appleid.com',
  ...overrides,
});

export async function appleProof(
  claims: JWTPayload = {},
  proof: Partial<AppleProof> = {},
  key: { kid: string; privateKey: CryptoKey } = appleKey,
): Promise<AppleProof> {
  return {
    identityToken: await sign(appleClaims(claims), key),
    authorizationCode: 'c-code',
    nonce: RAW_NONCE,
    givenName: 'Sam',
    familyName: 'Lee',
    ...proof,
  };
}

export const googleClaims = (overrides: JWTPayload = {}): JWTPayload => ({
  iss: 'https://accounts.google.com',
  aud: GOOGLE_CLIENT,
  sub: '1098765432100',
  iat: SECONDS,
  exp: SECONDS + 3600,
  email: 'sam@gmail.com',
  name: 'Sam Lee',
  given_name: 'Sam',
  picture: 'https://example.com/sam.png',
  ...overrides,
});

/** What a verified sign-in hands the account logic. */
export const google = (subject: string, overrides: Partial<Proven> = {}): Proven => ({
  provider: 'google',
  subject,
  email: `${subject}@gmail.com`,
  name: `Name ${subject}`,
  givenName: `Given ${subject}`,
  photo: `https://example.com/${subject}.png`,
  ...overrides,
});

export const apple = (subject: string, overrides: Partial<Proven> = {}): Proven => ({
  provider: 'apple',
  subject,
  email: `${subject}@privaterelay.appleid.com`,
  name: '',
  givenName: '',
  photo: null,
  authorizationCode: 'code',
  ...overrides,
});
