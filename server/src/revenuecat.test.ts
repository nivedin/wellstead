import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

import { deleteAccount, type Store } from './accounts';
import { appleBilling } from './app-store';
import { claim, refresh, storeToken, type Billing, type StoreSubscription } from './plus';
import { forgetDeleted, passOn, report, reportWaiting, revenueCatConfig, type RevenueCatConfig } from './revenuecat';
import { appStore, DAY, fakeApple, jws, statuses, transaction, type Call } from './test-app-store';
import { migratedD1, type TestDb } from './test-d1';

const SINCE = Date.UTC(2026, 11, 26);
const NOW = Date.UTC(2027, 0, 10, 12);
const RECEIPTS = 'https://api.revenuecat.com/v1/receipts';
const APPLE_URL = 'https://api.revenuecat.com/v1/incoming-webhooks/apple-server-to-server-notification/abc';

const config: RevenueCatConfig = {
  key: 'sk_secret',
  apps: { apple: 'appl_public', google: 'goog_public' },
  appleUrl: APPLE_URL,
  since: SINCE,
};
const noStore: Store = { closeIfEmpty: async () => true, reopen: async () => {}, destroy: async () => {} };

let db: TestDb;
let logged: string[];

/** A stand-in for RevenueCat: answers each call with the next status, or nothing for null. */
function fakeRevenueCat(...statusesToGive: (number | null)[]) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const status = statusesToGive.shift();
    if (status === undefined) throw new Error('RevenueCat was called more than expected');
    if (status === null) throw new Error('No answer');
    return new Response('{}', { status });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

function addAccount(id: string, createdAt = SINCE) {
  db.raw
    .prepare(
      `INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
       VALUES (?, ?, 'ann@example.com', 'Ann Lee', 'Ann', NULL, ?, ?)`,
    )
    .run(id, `none:${id}`, createdAt, createdAt);
}

const bought = (more: Partial<StoreSubscription> = {}): StoreSubscription => ({
  store: 'apple',
  id: '2000000000000001',
  product: 'dailygoals.plus.yearly',
  environment: 'Production',
  accountToken: null,
  replaces: null,
  activeUntil: NOW + 300 * DAY,
  renews: true,
  unacknowledged: false,
  receipt: 'signed.by.apple',
  ...more,
});

/** Keeps a subscription for the account, as `claim` does. */
async function hold(account: string, subscription = bought()) {
  const billing: Billing = { store: subscription.store, lookUp: async () => subscription };
  assert.equal(await claim(db, billing, account, subscription.id, NOW), 'ok');
}

const sentAt = (id = '2000000000000001') =>
  (db.raw.prepare('SELECT revenuecat_at FROM subscription WHERE original_transaction_id = ?').get(id) as
    | { revenuecat_at: number | null }
    | undefined)?.revenuecat_at;
const toForget = () => db.raw.prepare('SELECT customer FROM revenuecat_forget').all().map((r) => r.customer);
const forgetUrl = (token: string) => `https://api.revenuecat.com/v1/subscribers/${token}`;

beforeEach(() => {
  db = migratedD1();
  logged = [];
  mock.method(console, 'error', (...args: unknown[]) => void logged.push(args.map(String).join(' ')));
  addAccount('a');
});
afterEach(() => mock.restoreAll());

describe('revenueCatConfig', () => {
  test('null without a key or a date to start from; the apps’ keys and the notification address may be missing', () => {
    const env = { REVENUECAT_KEY: ' sk_secret\n', REVENUECAT_SINCE: '2026-12-26' };
    assert.deepEqual(revenueCatConfig(env), { ...config, apps: { apple: null, google: null }, appleUrl: null });
    const whole = {
      ...env,
      REVENUECAT_APP_STORE_APP: 'appl_public\n',
      REVENUECAT_PLAY_APP: 'goog_public',
      REVENUECAT_APPLE_URL: `${APPLE_URL}\n`,
    };
    assert.deepEqual(revenueCatConfig(whole), config);
    assert.equal(revenueCatConfig({ ...env, REVENUECAT_KEY: ' ' }), null);
    assert.equal(revenueCatConfig({ ...env, REVENUECAT_SINCE: undefined }), null);
    assert.equal(revenueCatConfig({ ...env, REVENUECAT_SINCE: 'soon' }), null);
  });
});

describe('report', () => {
  test('sends the purchase under the store token, and nothing else about the person', async () => {
    await hold('a');
    const rc = fakeRevenueCat(200);
    await report(db, config, 'a', bought(), NOW, rc);
    assert.equal(rc.calls.length, 1);
    const { url, init } = rc.calls[0];
    assert.equal(url, RECEIPTS);
    assert.equal(init.method, 'POST');
    assert.deepEqual(init.headers, {
      // Its app's public key: RevenueCat refuses the secret one here.
      Authorization: 'Bearer appl_public',
      'Content-Type': 'application/json',
      'X-Platform': 'ios',
    });
    assert.deepEqual(JSON.parse(String(init.body)), {
      app_user_id: await storeToken(db, 'a'),
      fetch_token: 'signed.by.apple',
      product_id: 'dailygoals.plus.yearly',
    });
    assert.equal(sentAt(), NOW);
  });

  test('sends Google Play’s purchase token as Android’s', async () => {
    const google = bought({ store: 'google', id: 'purchase-token', receipt: 'purchase-token' });
    await hold('a', google);
    const rc = fakeRevenueCat(201);
    await report(db, config, 'a', google, NOW, rc);
    const headers = rc.calls[0].init.headers as Record<string, string>;
    assert.equal(headers['X-Platform'], 'android');
    assert.equal(headers.Authorization, 'Bearer goog_public');
    assert.equal(JSON.parse(String(rc.calls[0].init.body)).fetch_token, 'purchase-token');
  });

  test('keeps a store’s purchases waiting while it has no app there', async () => {
    await hold('a');
    const rc = fakeRevenueCat();
    await report(db, { ...config, apps: { apple: null, google: 'goog_public' } }, 'a', bought(), NOW, rc);
    assert.equal(rc.calls.length, 0);
    assert.equal(sentAt(), null);
  });

  test('one bought again for another account is that one’s, and the first is let go, until it buys again', async () => {
    addAccount('b');
    const [tokenA, tokenB] = [await storeToken(db, 'a'), await storeToken(db, 'b')];
    const rc = fakeRevenueCat(200, 200, 200);
    await hold('a', bought({ accountToken: tokenA }));
    await report(db, config, 'a', bought(), NOW, rc);
    await hold('b', bought({ accountToken: tokenB }));
    assert.deepEqual([sentAt(), toForget()], [null, [tokenA]]);
    await report(db, config, 'b', bought(), NOW + DAY, rc);
    assert.deepEqual([sentAt(), toForget()], [NOW + DAY, [tokenA]]);
    assert.equal(JSON.parse(String(rc.calls[1].init.body)).app_user_id, tokenB);

    const other = bought({ id: '2000000000000009', accountToken: tokenA });
    await hold('a', other);
    await report(db, config, 'a', other, NOW + 2 * DAY, rc);
    assert.deepEqual(toForget(), []);
  });

  test('one that goes to another account leaves the first where it is while that holds another', async () => {
    addAccount('b');
    const rc = fakeRevenueCat(200, 200);
    const other = bought({ id: '2000000000000009' });
    for (const subscription of [bought(), other]) {
      await hold('a', subscription);
      await report(db, config, 'a', subscription, NOW, rc);
    }
    await hold('b', bought({ accountToken: await storeToken(db, 'b') }));
    assert.deepEqual([sentAt(), sentAt(other.id), toForget()], [null, NOW, []]);
  });

  test('sends each purchase once', async () => {
    await hold('a');
    const rc = fakeRevenueCat(200);
    await report(db, config, 'a', bought(), NOW, rc);
    await report(db, config, 'a', bought(), NOW + DAY, rc);
    assert.equal(rc.calls.length, 1);
    assert.equal(sentAt(), NOW);
  });

  test('never sends an account from before the policy named RevenueCat', async () => {
    addAccount('old', SINCE - 1);
    await hold('old');
    await report(db, config, 'old', bought(), NOW, fakeRevenueCat());
    await reportWaiting(db, config, { apple: { store: 'apple', lookUp: () => assert.fail('asked') } }, NOW);
    assert.equal(sentAt(), null);
  });

  test('waits for the next time when RevenueCat refuses or doesn’t answer, logging no token', async () => {
    await hold('a');
    await report(db, config, 'a', bought(), NOW, fakeRevenueCat(500));
    await report(db, config, 'a', bought(), NOW, fakeRevenueCat(404));
    await report(db, config, 'a', bought(), NOW, fakeRevenueCat(null));
    assert.equal(sentAt(), null);
    assert.deepEqual(logged, [
      'RevenueCat purchase failed: 500',
      'RevenueCat purchase failed: 404',
      'RevenueCat purchase failed: no answer',
    ]);
  });

  test('an account deleted while its purchase is on its way is deleted there too', async () => {
    await hold('a');
    const token = await storeToken(db, 'a');
    const rc = fakeRevenueCat(200, 200);
    const fetcher = (async (url: string, init: RequestInit) => {
      if (url === RECEIPTS) await deleteAccount(db, noStore, 'a');
      return rc.fetcher(url, init);
    }) as typeof fetch;
    await report(db, config, 'a', bought(), NOW, { fetcher });
    assert.deepEqual(rc.calls.map((c) => [c.init.method, c.url]), [['POST', RECEIPTS], ['DELETE', forgetUrl(token)]]);
    assert.deepEqual(toForget(), []);
  });
});

describe('a claim', () => {
  test('hears back before RevenueCat does, with Apple’s own signed transaction to send', async () => {
    const token = await storeToken(db, 'a');
    const paid = transaction(NOW + 300 * DAY, token);
    const kept: [string, string][] = [];
    const billing: Billing = {
      ...appleBilling(appStore, { fetcher: fakeApple(statuses({ status: 1, transaction: paid })).fetcher }),
      kept: (account, subscription) => void kept.push([account, subscription.receipt]),
    };
    assert.equal(await claim(db, billing, 'a', '2000000000000002', NOW), 'ok');
    assert.deepEqual(kept, [['a', jws(paid)]]);
  });

  test('of another account’s purchase is told as the holder’s', async () => {
    addAccount('b');
    const kept: string[] = [];
    const subscription = bought({ accountToken: await storeToken(db, 'a') });
    const billing: Billing = { store: 'apple', lookUp: async () => subscription, kept: (account) => void kept.push(account) };
    assert.equal(await claim(db, billing, 'b', subscription.id, NOW), 'in_use');
    assert.deepEqual(kept, ['a']);
  });
});

describe('reportWaiting', () => {
  test('asks the store again about active purchases not taken yet, and only those', async () => {
    await hold('a');
    await hold('a', bought({ id: 'taken' }));
    await hold('a', bought({ id: 'ended', activeUntil: NOW - DAY }));
    await report(db, config, 'a', bought({ id: 'taken' }), NOW, fakeRevenueCat(200));
    const rc = fakeRevenueCat(200);
    const asked: string[] = [];
    const sending: Promise<void>[] = [];
    const apple: Billing = {
      store: 'apple',
      lookUp: async (id) => (asked.push(id), bought({ id })),
      kept: (account, subscription, now) => void sending.push(report(db, config, account, subscription, now, rc)),
    };
    await reportWaiting(db, config, { apple }, NOW + 1);
    await Promise.all(sending);
    assert.deepEqual(asked, ['2000000000000001']);
    assert.equal(sentAt(), NOW + 1);
    // A store with no app in RevenueCat isn't asked.
    await hold('a', bought({ id: 'waits' }));
    await reportWaiting(db, { ...config, apps: { apple: null, google: null } }, { apple }, NOW + 2);
    assert.equal(asked.length, 1);
    db.raw.exec("DELETE FROM subscription WHERE original_transaction_id = 'waits'");
    // Google Play isn't set up: nothing to ask.
    await hold('a', bought({ store: 'google', id: 'play' }));
    await reportWaiting(db, config, { apple }, NOW + 2);
    assert.equal(asked.length, 1);
  });
});

describe('deleting an account', () => {
  test('has RevenueCat delete it, trying again until it does', async () => {
    await hold('a');
    await report(db, config, 'a', bought(), NOW, fakeRevenueCat(200));
    const token = await storeToken(db, 'a');
    await deleteAccount(db, noStore, 'a');
    assert.deepEqual(toForget(), [token]);
    await forgetDeleted(db, config, fakeRevenueCat(500));
    await forgetDeleted(db, config, fakeRevenueCat(null));
    assert.deepEqual(toForget(), [token]);
    const rc = fakeRevenueCat(200);
    await forgetDeleted(db, config, rc);
    assert.deepEqual([rc.calls[0].init.method, rc.calls[0].url], ['DELETE', forgetUrl(token)]);
    assert.deepEqual(rc.calls[0].init.headers, { Authorization: 'Bearer sk_secret' });
    assert.deepEqual(toForget(), []);
  });

  test('a customer RevenueCat no longer has is done with', async () => {
    db.raw.exec("INSERT INTO revenuecat_forget VALUES ('gone', 1)");
    await forgetDeleted(db, config, fakeRevenueCat(404));
    assert.deepEqual([toForget(), logged], [[], []]);
  });

  test('leaves nothing to do for one RevenueCat never knew', async () => {
    await hold('a');
    await deleteAccount(db, noStore, 'a');
    assert.deepEqual(toForget(), []);
  });
});

describe('passOn', () => {
  test('sends Apple’s notification as it came, only for a purchase RevenueCat has', async () => {
    const body = '{"signedPayload": "a.b.c"}';
    await hold('a');
    await passOn(db, config, '2000000000000001', body, fakeRevenueCat());
    await report(db, config, 'a', bought(), NOW, fakeRevenueCat(200));
    const rc = fakeRevenueCat(200);
    await passOn(db, config, '2000000000000001', body, rc);
    assert.deepEqual([rc.calls[0].url, rc.calls[0].init.body], [APPLE_URL, body]);
    await passOn(db, { ...config, appleUrl: null }, '2000000000000001', body, fakeRevenueCat());
  });

  test('tries twice, and stops with the account', async () => {
    await hold('a');
    await report(db, config, 'a', bought(), NOW, fakeRevenueCat(200));
    const rc = fakeRevenueCat(500, 200);
    await passOn(db, config, '2000000000000001', '{}', rc);
    assert.equal(rc.calls.length, 2);
    await deleteAccount(db, noStore, 'a');
    await passOn(db, config, '2000000000000001', '{}', fakeRevenueCat());
  });

  test('a refund the server hears of still ends Plus without RevenueCat', async () => {
    await hold('a');
    const refunded: Billing = { store: 'apple', lookUp: async () => bought({ activeUntil: 0 }) };
    assert.equal(await refresh(db, refunded, '2000000000000001', NOW), true);
    assert.equal(db.raw.prepare('SELECT active_until FROM subscription').get()?.active_until, 0);
  });
});
