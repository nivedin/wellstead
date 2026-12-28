import assert from 'node:assert/strict';
import { describe, mock, test } from 'node:test';

import { jwtVerify } from 'jose';

import { apiToken, appStoreConfig, fromApple, lookUp, notifiedTransaction } from './app-store';
import { TEST_LIFETIME } from './plus';
import { HEDGE } from './ask';
import { FOREVER } from '../../src/lib/plus-protocol';
import {
  appStore,
  DAY,
  fakeApple,
  jws,
  lifetime,
  notFound,
  signing,
  statuses,
  transaction,
  transactionInfo,
} from './test-app-store';

const NOW = Date.UTC(2026, 11, 15, 12);
const TOKEN = 'A1B2C3D4-0000-4000-8000-00000000000A';
const asked = (host: string, about: string) => `https://${host}.apple.com/inApps/v1/${about}/2000000000000002`;
const PRODUCTION = asked('api.storekit', 'transactions');
const PRODUCTION_STATUS = asked('api.storekit', 'subscriptions');
const SANDBOX = asked('api.storekit-sandbox', 'transactions');
const SANDBOX_STATUS = asked('api.storekit-sandbox', 'subscriptions');

/** Every line logged, as text. */
function logs() {
  const lines: string[] = [];
  const keep = (...args: unknown[]) => void lines.push(args.map(String).join(' '));
  mock.method(console, 'log', keep);
  mock.method(console, 'error', keep);
  return lines;
}

const ask = (fetcher: typeof fetch) => lookUp(appStore, '2000000000000002', { fetcher, now: NOW });

describe('appStoreConfig', () => {
  const secrets = { APP_STORE_KEY: 'key', APP_STORE_KEY_ID: 'id', APP_STORE_ISSUER_ID: 'issuer', APPLE_CLIENT_ID: 'bundle' };

  test('is there once every secret is', () => {
    assert.deepEqual(appStoreConfig(secrets), { key: 'key', keyId: 'id', issuerId: 'issuer', bundleId: 'bundle' });
    for (const missing of ['APP_STORE_KEY', 'APP_STORE_KEY_ID', 'APP_STORE_ISSUER_ID'] as const) {
      assert.equal(appStoreConfig({ ...secrets, [missing]: undefined }), null, missing);
    }
  });

  test('lets go of a space or line break pasted around a secret', () => {
    const pasted = { ...secrets, APP_STORE_KEY_ID: ' id\n', APP_STORE_ISSUER_ID: 'issuer\n' };
    assert.deepEqual(appStoreConfig(pasted), { key: 'key', keyId: 'id', issuerId: 'issuer', bundleId: 'bundle' });
    assert.equal(appStoreConfig({ ...secrets, APP_STORE_ISSUER_ID: '\n' }), null);
  });
});

describe('apiToken', () => {
  test('is the JWT Apple asks for, good for ten minutes', async () => {
    const { payload, protectedHeader } = await jwtVerify(await apiToken(appStore, NOW), signing.publicKey, {
      currentDate: new Date(NOW),
    });
    assert.deepEqual(protectedHeader, { alg: 'ES256', kid: 'IAPKEY1234', typ: 'JWT' });
    const seconds = Math.floor(NOW / 1000);
    assert.deepEqual(payload, {
      iss: appStore.issuerId,
      iat: seconds,
      exp: seconds + 600,
      aud: 'appstoreconnect-v1',
      bid: 'com.nivedin.dailygoals',
    });
  });

  test('reads a key pasted with its line breaks written out', async () => {
    const pasted = { ...appStore, key: appStore.key.replace(/\n/g, '\\n') };
    await jwtVerify(await apiToken(pasted, NOW), signing.publicKey, { currentDate: new Date(NOW) });
  });
});

describe('lookUp', () => {
  test('a production subscription, asked about with the token', async () => {
    const apple = fakeApple(statuses({ status: 1, transaction: transaction(NOW + 300 * DAY, TOKEN) }));
    assert.deepEqual(await ask(apple.fetcher), {
      store: 'apple',
      id: '2000000000000001',
      product: 'dailygoals.plus.yearly',
      environment: 'Production',
      accountToken: TOKEN.toLowerCase(),
      replaces: null,
      activeUntil: NOW + 300 * DAY,
      renews: true,
      unacknowledged: false,
      receipt: jws(transaction(NOW + 300 * DAY, TOKEN)),
    });
    assert.deepEqual(
      apple.calls.map((c) => c.url),
      [PRODUCTION, PRODUCTION_STATUS],
    );
    const authorization = new Headers(apple.calls[0].init.headers).get('Authorization') ?? '';
    await jwtVerify(authorization.replace(/^Bearer /, ''), signing.publicKey, { currentDate: new Date(NOW) });
  });

  test('one production doesn’t know is asked of the sandbox, as App Review’s are', async () => {
    const apple = fakeApple(
      notFound(),
      statuses({ status: 1, transaction: transaction(NOW + DAY, TOKEN, { environment: 'Sandbox' }) }),
    );
    const found = await ask(apple.fetcher);
    assert.equal(typeof found === 'object' && found.environment, 'Sandbox');
    assert.deepEqual(
      apple.calls.map((c) => c.url),
      [PRODUCTION, SANDBOX, SANDBOX_STATUS],
    );
  });

  test('none either knows, or an id Apple calls invalid, is unknown', async () => {
    assert.equal(await ask(fakeApple(notFound(), notFound()).fetcher), 'unknown');
    assert.equal(await ask(fakeApple(Response.json({ errorCode: 4000006 }, { status: 400 })).fetcher), 'unknown');
  });

  test('Apple failing, slow to answer or refusing the key leaves it unavailable, logged without ids', async () => {
    const lines = logs();
    assert.equal(await ask(fakeApple(new Response('', { status: 500 })).fetcher), 'unavailable');
    assert.equal(await ask(fakeApple(new Response('', { status: 429 })).fetcher), 'unavailable');
    assert.equal(await ask(fakeApple(new Response('', { status: 401 })).fetcher), 'unavailable');
    const timedOut = () => new Error('timed out');
    assert.equal(await ask(fakeApple(timedOut(), timedOut()).fetcher), 'unavailable');
    assert.equal(await ask(fakeApple(notFound(), timedOut(), timedOut()).fetcher), 'unavailable');
    assert.equal(await ask(fakeApple(new Response('{"data": [', { status: 200 })).fetcher), 'unavailable');
    const broken = await lookUp({ ...appStore, key: 'not a key' }, '2000000000000002', { fetcher: fakeApple().fetcher });
    assert.equal(broken, 'unavailable');
    assert.equal(lines.length, 7);
    assert.ok(lines.every((line) => !/2000000000000|bearer|eyJ/i.test(line)), lines.join('\n'));
  });

  test('a request that gets no answer is sent again at once', async () => {
    const apple = fakeApple(new Error('no answer'), statuses({ status: 1, transaction: transaction(NOW + DAY, TOKEN) }));
    const found = await ask(apple.fetcher);
    assert.equal(typeof found === 'object' && found.activeUntil, NOW + DAY);
    assert.deepEqual(
      apple.calls.map((c) => c.url),
      [PRODUCTION, PRODUCTION, PRODUCTION_STATUS],
    );
  });

  test('one slow to answer gets a second beside it, and the first answer is taken', async () => {
    const urls: string[] = [];
    const answer = statuses({ status: 1, transaction: transaction(NOW + DAY, TOKEN) });
    // The first request is never answered, as happens now and then; the second is at once.
    const fetcher = ((url: string) => {
      urls.push(url);
      if (urls.length === 1) return new Promise(() => {});
      return Promise.resolve(url === PRODUCTION ? transactionInfo(transaction(NOW + DAY, TOKEN)) : answer);
    }) as unknown as typeof fetch;
    const started = performance.now();
    const found = await ask(fetcher);
    const took = performance.now() - started;
    assert.equal(typeof found === 'object' && found.activeUntil, NOW + DAY);
    assert.deepEqual(urls, [PRODUCTION, PRODUCTION, PRODUCTION_STATUS]);
    assert.ok(took >= HEDGE - 50 && took < HEDGE + 1_000, `took ${took} ms`);
  });

  test('in its grace period, it gives Plus until the grace period ends', async () => {
    const grace = NOW + 16 * DAY;
    const found = await ask(
      fakeApple(
        statuses({
          status: 4,
          transaction: transaction(NOW - DAY, TOKEN),
          renewal: { gracePeriodExpiresDate: grace },
        }),
      ).fetcher,
    );
    assert.equal(typeof found === 'object' && found.activeUntil, grace);
  });

  test('a refund ends it at once', async () => {
    const revoked = await ask(fakeApple(statuses({ status: 5, transaction: transaction(NOW + DAY, TOKEN) })).fetcher);
    assert.equal(typeof revoked === 'object' && revoked.activeUntil, 0);
    const refunded = await ask(
      fakeApple(statuses({ status: 1, transaction: transaction(NOW + DAY, TOKEN, { revocationDate: NOW }) })).fetcher,
    );
    assert.equal(typeof refunded === 'object' && refunded.activeUntil, 0);
  });

  test('a cancelled one still gives Plus until it ends, and says it won’t renew', async () => {
    const found = await ask(
      fakeApple(statuses({ status: 1, transaction: transaction(NOW + DAY, null), renewal: { autoRenewStatus: 0 } })).fetcher,
    );
    assert.equal(typeof found === 'object' && found.renews, false);
    assert.equal(typeof found === 'object' && found.accountToken, null);
  });

  test('another app’s subscription, or another product, isn’t Plus', async () => {
    const other = { bundleId: 'com.example.other' };
    assert.equal(
      await ask(fakeApple(statuses({ status: 1, transaction: transaction(NOW + DAY, TOKEN, other) })).fetcher),
      'unknown',
    );
    const product = { productId: 'dailygoals.coach.monthly' };
    assert.equal(
      await ask(fakeApple(statuses({ status: 1, transaction: transaction(NOW + DAY, TOKEN, product) })).fetcher),
      'unknown',
    );
  });

  test('of several, the one that runs longest', async () => {
    const found = await ask(
      fakeApple(
        statuses(
          { status: 2, transaction: transaction(NOW - DAY, TOKEN, { originalTransactionId: '1' }) },
          { status: 1, transaction: transaction(NOW + DAY, TOKEN, { originalTransactionId: '2' }) },
        ),
      ).fetcher,
    );
    assert.equal(typeof found === 'object' && found.id, '2');
  });
});

describe('lookUp, for Lifetime', () => {
  test('gives Plus for good, without asking about the person’s subscriptions', async () => {
    const apple = fakeApple(transactionInfo(lifetime(TOKEN)));
    assert.deepEqual(await ask(apple.fetcher), {
      store: 'apple',
      id: '2000000000000009',
      product: 'dailygoals.plus.lifetime',
      environment: 'Production',
      accountToken: TOKEN.toLowerCase(),
      replaces: null,
      activeUntil: FOREVER,
      renews: false,
      unacknowledged: false,
      receipt: jws(lifetime(TOKEN)),
    });
    assert.deepEqual(
      apple.calls.map((c) => c.url),
      [PRODUCTION],
    );
  });

  test('a refund ends it at once', async () => {
    const found = await ask(fakeApple(transactionInfo(lifetime(TOKEN, { revocationDate: NOW, revocationReason: 0 }))).fetcher);
    assert.equal(typeof found === 'object' && found.activeUntil, 0);
  });

  test('a test purchase is the sandbox’s', async () => {
    const free = lifetime(TOKEN, { environment: 'Sandbox', purchaseDate: NOW, originalPurchaseDate: NOW });
    const apple = fakeApple(notFound(), transactionInfo(free));
    const found = await ask(apple.fetcher);
    assert.equal(typeof found === 'object' && found.environment, 'Sandbox');
    // Nobody paid for it, so it isn't for good.
    assert.equal(typeof found === 'object' && found.activeUntil, NOW + TEST_LIFETIME);
    assert.deepEqual(
      apple.calls.map((c) => c.url),
      [PRODUCTION, SANDBOX],
    );
  });

  test('another app’s, or an answer without a transaction, is unknown', async () => {
    const other = lifetime(TOKEN, { bundleId: 'com.example.other' });
    assert.equal(await ask(fakeApple(transactionInfo(other)).fetcher), 'unknown');
    assert.equal(await ask(fakeApple(Response.json({})).fetcher), 'unknown');
  });
});

describe('fromApple', () => {
  test('is Apple’s 17.0.0.0/8 only', () => {
    for (const ip of ['17.0.0.1', '17.58.101.4', '::ffff:17.1.2.3']) assert.equal(fromApple(ip), true, ip);
    for (const ip of [null, '', '170.1.2.3', '18.0.0.1', '1.17.0.0', '17.0.0', '17.0.0.256', '2001:db8::17', 'x.17.0.0']) {
      assert.equal(fromApple(ip), false, String(ip));
    }
  });
});

describe('notifiedTransaction', () => {
  const notification = (data: Record<string, unknown>) => ({
    signedPayload: jws({ notificationType: 'DID_RENEW', notificationUUID: 'u', version: '2.0', signedDate: NOW, data }),
  });

  test('names Lifetime when it’s about that, as when it’s refunded', () => {
    const body = notification({ bundleId: appStore.bundleId, signedTransactionInfo: jws(lifetime(TOKEN)) });
    assert.equal(notifiedTransaction(body, appStore.bundleId), '2000000000000009');
  });

  test('names the subscription a notification is about', () => {
    const body = notification({
      bundleId: appStore.bundleId,
      environment: 'Production',
      signedTransactionInfo: jws(transaction(NOW + DAY, TOKEN)),
    });
    assert.equal(notifiedTransaction(body, appStore.bundleId), '2000000000000001');
  });

  test('none for another app, Apple’s test notification, or anything else', () => {
    const other = notification({ bundleId: 'com.example.other', signedTransactionInfo: jws(transaction(NOW, TOKEN)) });
    assert.equal(notifiedTransaction(other, appStore.bundleId), null);
    const test = { signedPayload: jws({ notificationType: 'TEST', data: { bundleId: appStore.bundleId } }) };
    assert.equal(notifiedTransaction(test, appStore.bundleId), null);
    for (const junk of [null, 'x', {}, { signedPayload: 'a.b.c' }, { signedPayload: 7 }]) {
      assert.equal(notifiedTransaction(junk, appStore.bundleId), null);
    }
  });
});
