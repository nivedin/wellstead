import { jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

import type { AppleProof, Provider } from '../../src/lib/sync-protocol';

/** Who a provider's signed token says this is. */
export type Proven = {
  provider: Provider;
  subject: string;
  email: string;
  name: string;
  givenName: string;
  photo: string | null;
  /** Apple only: the code to exchange for a refresh token. */
  authorizationCode?: string | null;
};

/** What Apple's tokens are checked against; Apple's keys are at `APPLE_JWKS_URL`. */
const APPLE_ISSUER = 'https://appleid.apple.com';
/** An Apple token older than this is refused, whatever its `exp` says: the sheet was just shown. */
const APPLE_MAX_AGE = 600;
/** Seconds of clock difference forgiven between Apple and the Worker. */
const CLOCK_TOLERANCE = 30;
/** Extra seconds a used nonce is kept past its token's last valid instant, for drift between isolates. */
const NONCE_MARGIN = 60;

const text = (claims: JWTPayload, key: string) => (typeof claims[key] === 'string' ? (claims[key] as string) : '');

/**
 * Google's ID token, checked against Google's keys, issuer and `clientId` (the Web client: Android and
 * iOS tokens both name it). Null when it doesn't hold.
 */
export async function verifyGoogle(
  token: string,
  keys: JWTVerifyGetKey,
  clientId: string,
  now = Date.now(),
): Promise<Proven | null> {
  // An empty audience would skip the audience check and admit tokens meant for any app.
  if (!clientId) throw new Error('GOOGLE_CLIENT_ID is not set');
  let claims: JWTPayload;
  try {
    ({ payload: claims } = await jwtVerify(token, keys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: clientId,
      currentDate: new Date(now),
    }));
  } catch {
    return null;
  }
  // `none:` is the placeholder in account.google_sub; Google's subjects are digits.
  if (!claims.sub || claims.sub.startsWith('none:')) return null;
  return {
    provider: 'google',
    subject: claims.sub,
    email: text(claims, 'email'),
    name: text(claims, 'name'),
    givenName: text(claims, 'given_name'),
    photo: text(claims, 'picture') || null,
  };
}

export type ProvenApple = Proven & {
  /** The token's nonce claim: SHA-256 of the raw nonce, in lowercase hex. */
  nonceHash: string;
  /** Milliseconds: past this the token can't verify again, so its nonce needn't be remembered. */
  usableUntil: number;
};

/**
 * Apple's identity token, checked against Apple's keys, issuer, `clientId` (the app's bundle id), its
 * age, and the nonce the phone made for this sign-in. The name comes from the phone, as Apple gives it
 * only once and doesn't sign it; the email only from the token. Null when it doesn't hold.
 */
export async function verifyApple(
  proof: AppleProof,
  keys: JWTVerifyGetKey,
  clientId: string,
  now: number,
): Promise<ProvenApple | null> {
  if (!clientId) throw new Error('APPLE_CLIENT_ID is not set');
  let claims: JWTPayload;
  try {
    ({ payload: claims } = await jwtVerify(proof.identityToken, keys, {
      issuer: APPLE_ISSUER,
      audience: clientId,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat'],
      maxTokenAge: APPLE_MAX_AGE,
      clockTolerance: CLOCK_TOLERANCE,
      currentDate: new Date(now),
    }));
  } catch {
    return null;
  }
  if (typeof claims.sub !== 'string' || !claims.sub) return null;
  if (typeof claims.nonce !== 'string' || claims.nonce !== (await sha256Hex(proof.nonce))) return null;

  const given = proof.givenName?.trim() ?? '';
  const family = proof.familyName?.trim() ?? '';
  const { exp, iat } = claims as { exp: number; iat: number };
  return {
    provider: 'apple',
    subject: claims.sub,
    email: text(claims, 'email'),
    name: [given, family].filter(Boolean).join(' '),
    givenName: given,
    photo: null,
    authorizationCode: proof.authorizationCode,
    nonceHash: claims.nonce,
    // The earlier of `exp` and `iat` + the maximum age, each with the tolerance jose allows, plus a margin.
    usableUntil: (Math.min(exp, iat + APPLE_MAX_AGE) + CLOCK_TOLERANCE + NONCE_MARGIN) * 1000,
  };
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
