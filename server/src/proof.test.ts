import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { SignJWT, UnsecuredJWT } from 'jose';

import { isAppleProof } from '../../src/lib/sync-protocol';

import { verifyApple, verifyGoogle } from './proof';
import {
  APPLE_CLIENT,
  appleClaims,
  appleKeys,
  appleProof,
  GOOGLE_CLIENT,
  googleClaims,
  googleKey,
  googleKeys,
  NONCE_HASH,
  NOW,
  RAW_NONCE,
  SECONDS,
  sign,
  strangerKey,
} from './test-tokens';

const verify = async (claims = {}, proof = {}, now = NOW) =>
  verifyApple(await appleProof(claims, proof), appleKeys, APPLE_CLIENT, now);

describe('verifyApple', () => {
  test('a valid token proves who it is, with the email from the token and the name from the phone', async () => {
    const proof = { ...(await appleProof()), email: 'body@example.com' } as never;
    const proven = await verifyApple(proof, appleKeys, APPLE_CLIENT, NOW);
    assert.deepEqual(proven, {
      provider: 'apple',
      subject: '001234.apple-subject.0001',
      email: 'x9k@privaterelay.appleid.com',
      name: 'Sam Lee',
      givenName: 'Sam',
      photo: null,
      authorizationCode: 'c-code',
      nonceHash: NONCE_HASH,
      usableUntil: (SECONDS + 600 + 90) * 1000,
    });
  });

  test('no email claim, no name and no code', async () => {
    const proven = await verify({ email: undefined }, { givenName: null, familyName: undefined, authorizationCode: null });
    assert.equal(proven?.email, '');
    assert.equal(proven?.name, '');
    assert.equal(proven?.givenName, '');
    assert.equal(proven?.authorizationCode, null);
  });

  test('names are trimmed, and a family name alone is the name', async () => {
    const proven = await verify({}, { givenName: '  ', familyName: ' Lee ' });
    assert.equal(proven?.name, 'Lee');
    assert.equal(proven?.givenName, '');
  });

  test('refuses the wrong issuer', async () => {
    assert.equal(await verify({ iss: 'https://accounts.google.com' }), null);
    assert.equal(await verify({ iss: 'https://appleid.apple.com/' }), null);
  });

  test('refuses another audience, Expo Go included', async () => {
    assert.equal(await verify({ aud: 'host.exp.Exponent' }), null);
    assert.equal(await verify({ aud: 'com.example.other' }), null);
  });

  test('exp: 29 seconds past is within the tolerance, 31 is not', async () => {
    const at = (exp: number) => verify({ iat: SECONDS - 100, exp }, {});
    assert.notEqual(await at(SECONDS - 29), null);
    assert.equal(await at(SECONDS - 31), null);
  });

  test('iat: 10 m 29 s old is accepted, 10 m 31 s is not, whatever exp says', async () => {
    const aged = (age: number) => verify({ iat: SECONDS - age, exp: SECONDS + 3600 });
    assert.notEqual(await aged(629), null);
    assert.equal(await aged(631), null);
  });

  test('refuses a token with no iat or no exp', async () => {
    assert.equal(await verify({ iat: undefined }), null);
    assert.equal(await verify({ exp: undefined }), null);
  });

  test('refuses a token from the future', async () => {
    assert.equal(await verify({ iat: SECONDS + 120, exp: SECONDS + 720 }), null);
  });

  test('refuses a token with no nonce, or one that is not the hash of the raw nonce sent', async () => {
    assert.equal(await verify({ nonce: undefined }), null);
    assert.equal(await verify({ nonce: RAW_NONCE }, { nonce: RAW_NONCE }), null);
    assert.equal(await verify({ nonce: NONCE_HASH.toUpperCase() }), null);
    assert.equal(await verify({}, { nonce: `${RAW_NONCE}x` }), null);
    // The hash sent as the nonce: the server hashes what it gets, so this can't match.
    assert.equal(await verify({}, { nonce: NONCE_HASH }), null);
  });

  test('refuses no subject', async () => {
    assert.equal(await verify({ sub: undefined }), null);
    assert.equal(await verify({ sub: '' }), null);
  });

  test('refuses a token signed with a key Apple never published, or unsigned, or with a shared secret', async () => {
    const stranger = await appleProof({}, {}, strangerKey);
    assert.equal(await verifyApple(stranger, appleKeys, APPLE_CLIENT, NOW), null);

    const unsigned = new UnsecuredJWT(appleClaims()).encode();
    assert.equal(await verifyApple({ ...(await appleProof()), identityToken: unsigned }, appleKeys, APPLE_CLIENT, NOW), null);

    const hs = await new SignJWT(appleClaims())
      .setProtectedHeader({ alg: 'HS256', kid: 'apple-1' })
      .sign(new TextEncoder().encode('a shared secret that is long enough'));
    assert.equal(await verifyApple({ ...(await appleProof()), identityToken: hs }, appleKeys, APPLE_CLIENT, NOW), null);

    assert.equal(await verifyApple({ ...(await appleProof()), identityToken: 'not.a.jwt' }, appleKeys, APPLE_CLIENT, NOW), null);
  });

  test('an empty client id throws rather than skip the audience check', async () => {
    await assert.rejects(verifyApple(await appleProof(), appleKeys, '', NOW));
  });

  test('usableUntil is the last instant the token verifies, plus a minute', async () => {
    const long = await verify({ iat: SECONDS, exp: SECONDS + 3600 });
    assert.equal(long?.usableUntil, (SECONDS + 600 + 30 + 60) * 1000);
    const short = await verify({ iat: SECONDS, exp: SECONDS + 120 });
    assert.equal(short?.usableUntil, (SECONDS + 120 + 30 + 60) * 1000);

    // A minute before it, the token still verifies; at it, it doesn't.
    const proof = await appleProof({ iat: SECONDS, exp: SECONDS + 120 });
    assert.notEqual(await verifyApple(proof, appleKeys, APPLE_CLIENT, short!.usableUntil - 61_000), null);
    assert.equal(await verifyApple(proof, appleKeys, APPLE_CLIENT, short!.usableUntil - 60_000), null);
  });
});

describe('verifyGoogle', () => {
  const token = (claims = {}) => sign(googleClaims(claims), googleKey);

  test('both of Google issuers are accepted, and the profile is read', async () => {
    for (const iss of ['https://accounts.google.com', 'accounts.google.com']) {
      assert.deepEqual(await verifyGoogle(await token({ iss }), googleKeys, GOOGLE_CLIENT, NOW), {
        provider: 'google',
        subject: '1098765432100',
        email: 'sam@gmail.com',
        name: 'Sam Lee',
        givenName: 'Sam',
        photo: 'https://example.com/sam.png',
      });
    }
  });

  test('refuses the wrong audience, an expired token, another issuer, and a subject in the placeholder space', async () => {
    assert.equal(await verifyGoogle(await token({ aud: 'ios-client' }), googleKeys, GOOGLE_CLIENT, NOW), null);
    assert.equal(await verifyGoogle(await token({ exp: SECONDS - 1 }), googleKeys, GOOGLE_CLIENT, NOW), null);
    assert.equal(await verifyGoogle(await token({ iss: 'https://appleid.apple.com' }), googleKeys, GOOGLE_CLIENT, NOW), null);
    assert.equal(await verifyGoogle(await token({ sub: 'none:x' }), googleKeys, GOOGLE_CLIENT, NOW), null);
    assert.equal(await verifyGoogle(await token({ sub: undefined }), googleKeys, GOOGLE_CLIENT, NOW), null);
  });

  test('an Apple-signed token is not a Google one', async () => {
    assert.equal(await verifyGoogle(await sign(googleClaims()), googleKeys, GOOGLE_CLIENT, NOW), null);
  });

  test('an empty client id throws', async () => {
    await assert.rejects(verifyGoogle(await token(), googleKeys, '', NOW));
  });
});

describe('isAppleProof', () => {
  const ok = { identityToken: 'eyJ', authorizationCode: 'c', nonce: 'n'.repeat(16) };

  test('takes the shape the phone sends', () => {
    assert.equal(isAppleProof(ok), true);
    assert.equal(isAppleProof({ ...ok, authorizationCode: null }), true);
    assert.equal(isAppleProof({ ...ok, givenName: 'Sam', familyName: null }), true);
    assert.equal(isAppleProof({ ...ok, email: 'ignored@example.com' }), true);
    assert.equal(isAppleProof({ ...ok, nonce: 'n'.repeat(128), givenName: 'g'.repeat(100) }), true);
  });

  test('refuses anything else', () => {
    for (const bad of [
      null,
      'eyJ',
      [ok],
      { ...ok, identityToken: '' },
      { ...ok, identityToken: 'x'.repeat(8193) },
      { ...ok, identityToken: 1 },
      { ...ok, authorizationCode: undefined },
      { ...ok, authorizationCode: '' },
      { ...ok, authorizationCode: 'c'.repeat(1025) },
      { ...ok, nonce: 'n'.repeat(15) },
      { ...ok, nonce: 'n'.repeat(129) },
      { ...ok, nonce: undefined },
      { ...ok, givenName: 'g'.repeat(101) },
      { ...ok, familyName: 5 },
    ]) {
      assert.equal(isAppleProof(bad), false, JSON.stringify(bad));
    }
  });
});
