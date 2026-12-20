import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';

import { passedAccess } from './access';

const TEAM = 'example.cloudflareaccess.com';
const AUD = 'aud-of-the-admin-app';
const secrets = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD };

async function team() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }] });
  const sign = (claims: { iss?: string; aud?: string; exp?: string } = {}, key = privateKey) =>
    new SignJWT({ email: 'owner@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(claims.iss ?? `https://${TEAM}`)
      .setAudience(claims.aud ?? AUD)
      .setIssuedAt()
      .setExpirationTime(claims.exp ?? '5m')
      .sign(key);
  return { keys, sign };
}

const asserted = (token?: string) =>
  new Request('https://dailygoals-admin.example.workers.dev/api/overview', {
    headers: token ? { 'cf-access-jwt-assertion': token } : {},
  });

test('lets in a request Access signed for this application', async () => {
  const { keys, sign } = await team();
  assert.equal(await passedAccess(asserted(await sign()), secrets, keys), true);
  assert.equal(await passedAccess(asserted(await sign()), { ...secrets, ACCESS_TEAM_DOMAIN: `https://${TEAM}/` }, keys), true);
});

test('keeps out a request without an assertion, and everything while the secrets are missing', async () => {
  const { keys, sign } = await team();
  assert.equal(await passedAccess(asserted(), secrets, keys), false);
  assert.equal(await passedAccess(asserted(await sign()), {}, keys), false);
  assert.equal(await passedAccess(asserted(await sign()), { ACCESS_TEAM_DOMAIN: TEAM }, keys), false);
  assert.equal(await passedAccess(asserted(await sign()), { ACCESS_AUD: AUD }, keys), false);
});

test('keeps out an assertion for another application or team, an expired one, and one signed by another key', async () => {
  const { keys, sign } = await team();
  const stranger = await team();
  assert.equal(await passedAccess(asserted(await sign({ aud: 'another-app' })), secrets, keys), false);
  assert.equal(await passedAccess(asserted(await sign({ iss: 'https://other.cloudflareaccess.com' })), secrets, keys), false);
  assert.equal(await passedAccess(asserted(await sign({ exp: '-1m' })), secrets, keys), false);
  assert.equal(await passedAccess(asserted(await stranger.sign()), secrets, keys), false);
  assert.equal(await passedAccess(asserted('not-a-token'), secrets, keys), false);
});
