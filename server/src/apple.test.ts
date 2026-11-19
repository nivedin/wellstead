import assert from 'node:assert/strict';
import { beforeEach, describe, mock, test } from 'node:test';

import { exportPKCS8, generateKeyPair, jwtVerify, type CryptoKey } from 'jose';

import { appleIdentity, deleteAccount, link, saveRefreshToken, signInWith, type Store } from './accounts';
import {
  appleConfig,
  clientSecret,
  codeForDeletion,
  exchangeCode,
  revoke,
  revokeAtDeletion,
  storeAppleToken,
  type AppleConfig,
} from './apple';
import { migratedD1, type TestDb } from './test-d1';
import { apple, APPLE_CLIENT, appleKeys, appleProof, google, NOW } from './test-tokens';

const signing = await generateKeyPair('ES256', { extractable: true });
const config: AppleConfig = {
  teamId: '8G53AM9AZG',
  keyId: 'KEY123',
  privateKey: await exportPKCS8(signing.privateKey),
  clientId: APPLE_CLIENT,
};

type Call = { url: string; form: URLSearchParams; init: RequestInit };

/** A stand-in for Apple: answers each call with the next of `answers`, and records what it was sent. */
function fakeApple(...answers: (Response | Error)[]) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init, form: new URLSearchParams(init.body as URLSearchParams) });
    const answer = answers.shift() ?? new Response('{}', { status: 200 });
    if (answer instanceof Error) throw answer;
    return answer;
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

const tokenAnswer = (refresh: string) => Response.json({ access_token: 'access', refresh_token: refresh, id_token: 'id' });

/** Every line logged, as text. */
function logs() {
  const lines: string[] = [];
  const keep = (...args: unknown[]) => void lines.push(args.map(String).join(' '));
  mock.method(console, 'log', keep);
  mock.method(console, 'error', keep);
  return lines;
}

async function assertSecret(secret: string, key: CryptoKey = signing.publicKey) {
  const { payload, protectedHeader } = await jwtVerify(secret, key, { currentDate: new Date(NOW) });
  assert.deepEqual(protectedHeader, { alg: 'ES256', kid: 'KEY123' });
  assert.deepEqual(payload, {
    iss: '8G53AM9AZG',
    iat: Math.floor(NOW / 1000),
    exp: Math.floor(NOW / 1000) + 300,
    aud: 'https://appleid.apple.com',
    sub: APPLE_CLIENT,
  });
}

beforeEach(() => mock.restoreAll());

describe('appleConfig', () => {
  const env = { APPLE_CLIENT_ID: APPLE_CLIENT, APPLE_TEAM_ID: 't', APPLE_KEY_ID: 'k', APPLE_PRIVATE_KEY: 'p' };

  test('all three secrets make a config', () => {
    assert.deepEqual(appleConfig(env), { teamId: 't', keyId: 'k', privateKey: 'p', clientId: APPLE_CLIENT });
  });

  test('null while any is missing or empty', () => {
    for (const key of ['APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY', 'APPLE_CLIENT_ID'] as const) {
      assert.equal(appleConfig({ ...env, [key]: undefined } as never), null, key);
      assert.equal(appleConfig({ ...env, [key]: '' }), null, key);
    }
  });
});

describe('clientSecret', () => {
  test('an ES256 JWT from the team, for the app, to Apple, for five minutes', async () => {
    await assertSecret(await clientSecret(config, NOW));
  });

  test('a key whose line breaks were written out as \\n still reads', async () => {
    const flat = { ...config, privateKey: config.privateKey.replace(/\n/g, '\\n') };
    await assertSecret(await clientSecret(flat, NOW));
  });
});

describe('exchangeCode', () => {
  test('posts the code to /auth/token and returns the refresh token', async () => {
    const apple = fakeApple(tokenAnswer('refresh-1'));
    assert.equal(await exchangeCode(config, 'the-code', { fetcher: apple.fetcher, now: NOW }), 'refresh-1');
    const [call] = apple.calls;
    assert.equal(call.url, 'https://appleid.apple.com/auth/token');
    assert.equal(call.init.method, 'POST');
    assert.deepEqual(call.init.headers, { 'Content-Type': 'application/x-www-form-urlencoded' });
    assert.deepEqual([...call.form.keys()].sort(), ['client_id', 'client_secret', 'code', 'grant_type']);
    assert.equal(call.form.get('client_id'), APPLE_CLIENT);
    assert.equal(call.form.get('code'), 'the-code');
    assert.equal(call.form.get('grant_type'), 'authorization_code');
    await assertSecret(call.form.get('client_secret')!);
  });

  test('null when Apple refuses, gives none, or can’t be reached; nothing secret is logged', async () => {
    const lines = logs();
    const apple = fakeApple(
      Response.json({ error: 'invalid_grant', secret_detail: 'body-text' }, { status: 400 }),
      Response.json({ access_token: 'only-access' }),
      new Error('network down: the-code'),
    );
    for (let i = 0; i < 3; i++) assert.equal(await exchangeCode(config, 'the-code', { fetcher: apple.fetcher }), null);
    assert.deepEqual(lines, [
      'Apple token exchange failed: 400',
      'Apple token exchange gave no refresh token',
      'Apple token exchange failed: no answer',
    ]);
  });

  test('a garbage key gives null without throwing or calling Apple', async () => {
    const lines = logs();
    const apple = fakeApple();
    assert.equal(await exchangeCode({ ...config, privateKey: 'not a key' }, 'the-code', { fetcher: apple.fetcher }), null);
    assert.equal(apple.calls.length, 0);
    assert.deepEqual(lines, ['Apple key unusable']);
  });
});

describe('revoke', () => {
  test('posts the refresh token to /auth/revoke; true on 200', async () => {
    const lines = logs();
    const apple = fakeApple(new Response(null, { status: 200 }));
    assert.equal(await revoke(config, 'refresh-1', { fetcher: apple.fetcher, now: NOW, account: 'acc' }), true);
    const [call] = apple.calls;
    assert.equal(call.url, 'https://appleid.apple.com/auth/revoke');
    assert.deepEqual([...call.form.keys()].sort(), ['client_id', 'client_secret', 'token', 'token_type_hint']);
    assert.equal(call.form.get('token'), 'refresh-1');
    assert.equal(call.form.get('token_type_hint'), 'refresh_token');
    await assertSecret(call.form.get('client_secret')!);
    assert.deepEqual(lines, ['Apple access revoked (account acc)']);
  });

  test('false when Apple refuses or the key is garbage; the token never reaches the log', async () => {
    const lines = logs();
    const apple = fakeApple(Response.json({ error: 'invalid_client' }, { status: 400 }));
    assert.equal(await revoke(config, 'refresh-1', { fetcher: apple.fetcher, account: 'acc' }), false);
    assert.equal(await revoke({ ...config, privateKey: '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----' }, 'refresh-1'), false);
    assert.deepEqual(lines, ['Apple revocation failed: 400 (account acc)', 'Apple key unusable']);
  });
});

describe('storeAppleToken', () => {
  let db: TestDb;
  beforeEach(() => {
    db = migratedD1();
  });
  const stored = () =>
    db.raw.prepare(`SELECT refresh_token, refresh_token_at FROM identity WHERE provider = 'apple'`).get() as {
      refresh_token: string | null;
      refresh_token_at: number | null;
    };

  test('without the secrets: skipped and logged, sign-in unaffected', async () => {
    const lines = logs();
    await signInWith(db, apple('a1'), NOW);
    await storeAppleToken(db, null, 'a1', 'code', { now: NOW });
    assert.equal(stored().refresh_token, null);
    assert.deepEqual(lines, ['Apple token exchange skipped: secrets not set']);
  });

  test('exchanges and keeps the token; a fresh one isn’t exchanged again', async () => {
    await signInWith(db, apple('a1'), NOW);
    const apple1 = fakeApple(tokenAnswer('refresh-1'));
    await storeAppleToken(db, config, 'a1', 'code', { fetcher: apple1.fetcher, now: NOW });
    assert.deepEqual({ ...stored() }, { refresh_token: 'refresh-1', refresh_token_at: NOW });

    const apple2 = fakeApple(tokenAnswer('refresh-2'));
    await storeAppleToken(db, config, 'a1', 'code-2', { fetcher: apple2.fetcher, now: NOW + 1000 });
    assert.equal(apple2.calls.length, 0);
    assert.equal(stored().refresh_token, 'refresh-1');
  });

  test('the identity went meanwhile: the token just obtained is revoked', async () => {
    const apple1 = fakeApple(tokenAnswer('refresh-1'), new Response(null, { status: 200 }));
    await storeAppleToken(db, config, 'gone', 'code', { fetcher: apple1.fetcher, now: NOW });
    assert.deepEqual(
      apple1.calls.map((c) => [c.url, c.form.get('token') ?? c.form.get('code')]),
      [
        ['https://appleid.apple.com/auth/token', 'code'],
        ['https://appleid.apple.com/auth/revoke', 'refresh-1'],
      ],
    );
  });
});

describe('Delete Account', () => {
  let db: TestDb;
  let destroyed: string[];
  let store: Store;
  beforeEach(() => {
    db = migratedD1();
    destroyed = [];
    store = { closeIfEmpty: async () => true, reopen: async () => {}, destroy: async (id) => void destroyed.push(id) };
  });

  /** What the route does: check the proof, delete, then withdraw Apple's access. */
  async function close(accountId: string, proof: Awaited<ReturnType<typeof appleProof>> | undefined, cfg: AppleConfig | null, fetcher: typeof fetch) {
    const identity = await appleIdentity(db, accountId);
    const code = await codeForDeletion(db, accountId, proof, appleKeys, APPLE_CLIENT, NOW);
    await deleteAccount(db, store, accountId);
    if (identity || code) {
      await revokeAtDeletion(cfg, accountId, identity?.refreshToken ?? null, code, { fetcher, now: NOW });
    }
    return code;
  }

  const gone = (id: string) => {
    const n = (q: string) => Number((db.raw.prepare(q).get(id) as { n: number }).n);
    return (
      n('SELECT COUNT(*) AS n FROM account WHERE id = ?') +
        n('SELECT COUNT(*) AS n FROM identity WHERE account_id = ?') +
        n('SELECT COUNT(*) AS n FROM session WHERE account_id = ?') ===
        0 && destroyed.includes(id)
    );
  };

  async function appleAccount() {
    const id = await signInWith(db, apple('001234.apple-subject.0001'), NOW);
    await saveRefreshToken(db, '001234.apple-subject.0001', 'stored-refresh', NOW);
    db.raw.prepare('INSERT INTO session (token_hash, account_id, created_at, used_at) VALUES (?, ?, ?, ?)').run('h', id, NOW, NOW);
    return id;
  }

  test('a fresh proof for this account: its code is exchanged and that token revoked, then the stored one', async () => {
    const lines = logs();
    const id = await appleAccount();
    const apple1 = fakeApple(tokenAnswer('fresh-refresh'), new Response(null), new Response(null));
    assert.equal(await close(id, await appleProof(), config, apple1.fetcher), 'c-code');
    assert.ok(gone(id));
    assert.deepEqual(
      apple1.calls.map((c) => [new URL(c.url).pathname, c.form.get('code') ?? c.form.get('token')]),
      [
        ['/auth/token', 'c-code'],
        ['/auth/revoke', 'fresh-refresh'],
        ['/auth/revoke', 'stored-refresh'],
      ],
    );
    for (const secret of ['c-code', 'fresh-refresh', 'stored-refresh']) assert.ok(!lines.join('\n').includes(secret));
  });

  test('another Apple ID’s proof: the grant its sheet just made is withdrawn too, then the stored one', async () => {
    logs();
    const id = await appleAccount();
    const apple1 = fakeApple(tokenAnswer('other-refresh'), new Response(null), new Response(null));
    assert.equal(await close(id, await appleProof({ sub: 'someone-else' }), config, apple1.fetcher), 'c-code');
    assert.ok(gone(id));
    assert.deepEqual(
      apple1.calls.map((c) => [new URL(c.url).pathname, c.form.get('code') ?? c.form.get('token')]),
      [
        ['/auth/token', 'c-code'],
        ['/auth/revoke', 'other-refresh'],
        ['/auth/revoke', 'stored-refresh'],
      ],
    );
  });

  test('an Apple proof from an account with Google alone: its fresh grant is withdrawn', async () => {
    logs();
    const id = await signInWith(db, google('111'), NOW);
    const apple1 = fakeApple(tokenAnswer('fresh-refresh'), new Response(null));
    assert.equal(await close(id, await appleProof(), config, apple1.fetcher), 'c-code');
    assert.ok(gone(id));
    assert.deepEqual(
      apple1.calls.map((c) => new URL(c.url).pathname),
      ['/auth/token', '/auth/revoke'],
    );
  });

  test('a replayed or invalid proof is ignored, and deletion still happens', async () => {
    logs();
    const id = await appleAccount();
    const proof = await appleProof();
    await codeForDeletion(db, 'elsewhere', proof, appleKeys, APPLE_CLIENT, NOW); // uses the nonce
    const apple1 = fakeApple(new Response(null));
    assert.equal(await close(id, proof, config, apple1.fetcher), null);
    assert.equal(await close(await appleAccount(), await appleProof({ aud: 'x' }), config, apple1.fetcher), null);
    assert.ok(gone(id));
  });

  test('without the secrets: deleted all the same, and the skipped revocation is logged', async () => {
    const lines = logs();
    const id = await appleAccount();
    const apple1 = fakeApple();
    assert.equal(await close(id, await appleProof(), null, apple1.fetcher), 'c-code');
    assert.ok(gone(id));
    assert.equal(apple1.calls.length, 0);
    assert.deepEqual(lines, [`Apple revocation skipped: secrets not set (account ${id})`]);
  });

  test('Apple unreachable: deleted all the same', async () => {
    logs();
    const id = await appleAccount();
    const apple1 = fakeApple(new Error('down'), new Error('down'));
    await close(id, await appleProof(), config, apple1.fetcher);
    assert.ok(gone(id));
  });

  test('nothing stored and no proof: logged as skipped', async () => {
    const lines = logs();
    const id = await signInWith(db, apple('a1'), NOW);
    await close(id, undefined, config, fakeApple().fetcher);
    assert.ok(gone(id));
    assert.deepEqual(lines, [`Apple revocation skipped: no refresh token (account ${id})`]);
  });

  test('a Google-only account deletes as before, with nothing sent to Apple', async () => {
    const lines = logs();
    const id = await signInWith(db, google('111'), NOW);
    await link(db, store, id, google('111'), NOW);
    const apple1 = fakeApple();
    await close(id, undefined, config, apple1.fetcher);
    assert.ok(gone(id));
    assert.equal(apple1.calls.length, 0);
    assert.deepEqual(lines, []);
  });
});
