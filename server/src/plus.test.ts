import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import { reserve } from './ai';
import { bringUpToDate, claim, hasPlus, plusStatus, refresh, storeToken } from './plus';
import { migratedD1, type TestDb } from './test-d1';
import { appleBilling } from './app-store';
import { FOREVER } from '../../src/lib/plus-protocol';
import { appStore, DAY, fakeApple, lifetime, notFound, statuses, transaction, transactionInfo } from './test-app-store';

const NOW = Date.UTC(2026, 11, 15, 12);
const HOUR = DAY / 24;
const TRANSACTION = '2000000000000002';

let db: TestDb;

function addAccount(id: string) {
  db.raw
    .prepare(
      `INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
       VALUES (?, ?, '', '', '', NULL, ?, ?)`,
    )
    .run(id, `none:${id}`, NOW, NOW);
}

type Row = { account_id: string; active_until: number; renews: number; checked_at: number; environment: string };
const subscriptions = () =>
  db.raw
    .prepare('SELECT account_id, active_until, renews, checked_at, environment FROM subscription')
    .all()
    .map((r) => ({ ...r }) as Row);

/** Apple's answer: the yearly plan bought for `token`, active until `until`. */
const active = (until: number, token: string | null, renewal: Record<string, unknown> = {}) =>
  statuses({ status: 1, transaction: transaction(until, token), renewal });

const claimFor = (account: string, apple: ReturnType<typeof fakeApple>, now = NOW) =>
  claim(db, appleBilling(appStore, { fetcher: apple.fetcher }), account, TRANSACTION, now);

beforeEach(() => {
  db = migratedD1();
  addAccount('a');
  addAccount('b');
});

describe('storeToken', () => {
  test('is made once, the account’s own, and never its id', async () => {
    const token = await storeToken(db, 'a');
    assert.match(token, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(await storeToken(db, 'a'), token);
    assert.notEqual(await storeToken(db, 'b'), token);
  });
});

describe('claim', () => {
  test('a purchase made for the account gives it Plus', async () => {
    const token = await storeToken(db, 'a');
    assert.equal(await claimFor('a', fakeApple(active(NOW + 365 * DAY, token.toUpperCase()))), 'ok');
    assert.deepEqual(subscriptions(), [
      { account_id: 'a', active_until: NOW + 365 * DAY, renews: 1, checked_at: NOW, environment: 'Production' },
    ]);
    assert.equal(await hasPlus(db, 'a', NOW), true);
    assert.equal(await hasPlus(db, 'b', NOW), false);
  });

  test('one bought outside the app, naming no account, goes to the account that hands it over', async () => {
    assert.equal(await claimFor('b', fakeApple(active(NOW + DAY, null))), 'ok');
    assert.equal(await hasPlus(db, 'b', NOW), true);
  });

  test('one bought for another account stays with it, which hears Apple’s news', async () => {
    const tokenA = await storeToken(db, 'a');
    assert.equal(await claimFor('b', fakeApple(active(NOW + DAY, tokenA))), 'in_use');
    assert.deepEqual(subscriptions(), [
      { account_id: 'a', active_until: NOW + DAY, renews: 1, checked_at: NOW, environment: 'Production' },
    ]);
    assert.equal(await hasPlus(db, 'b', NOW), false);
  });

  test('one bought again signed in to another account goes to that one, though Apple keeps its id', async () => {
    const tokenA = await storeToken(db, 'a');
    const tokenB = await storeToken(db, 'b');
    const past = statuses({ status: 2, transaction: transaction(NOW - 300 * DAY, tokenA) });
    assert.equal(await claimFor('a', fakeApple(past)), 'ok');
    assert.equal(await hasPlus(db, 'a', NOW), false);
    assert.equal(await claimFor('b', fakeApple(active(NOW + 30 * DAY, tokenB))), 'ok');
    assert.equal(await hasPlus(db, 'b', NOW), true);
    assert.equal(await hasPlus(db, 'a', NOW), false);
  });

  test('one already given to an account stays with it', async () => {
    assert.equal(await claimFor('b', fakeApple(active(NOW + DAY, null))), 'ok');
    assert.equal(await claimFor('a', fakeApple(active(NOW + DAY, null))), 'in_use');
    assert.equal(await hasPlus(db, 'a', NOW), false);
    assert.equal(await hasPlus(db, 'b', NOW), true);
  });

  test('handed over again, it takes Apple’s latest word', async () => {
    const token = await storeToken(db, 'a');
    await claimFor('a', fakeApple(active(NOW + DAY, token)));
    await claimFor('a', fakeApple(active(NOW + 31 * DAY, token, { autoRenewStatus: 0 })), NOW + HOUR);
    assert.deepEqual(subscriptions(), [
      { account_id: 'a', active_until: NOW + 31 * DAY, renews: 0, checked_at: NOW + HOUR, environment: 'Production' },
    ]);
  });

  test('nothing is kept when Apple doesn’t know it or can’t be asked', async () => {
    assert.equal(await claimFor('a', fakeApple(notFound(), notFound())), 'unknown');
    assert.equal(await claimFor('a', fakeApple(new Response('', { status: 503 }))), 'unavailable');
    assert.deepEqual(subscriptions(), []);
  });

  test('a sandbox purchase gives Plus too, as App Review’s does', async () => {
    const token = await storeToken(db, 'a');
    const sandbox = statuses({ status: 1, transaction: transaction(NOW + DAY, token, { environment: 'Sandbox' }) });
    assert.equal(await claimFor('a', fakeApple(notFound(), sandbox)), 'ok');
    assert.equal(subscriptions()[0].environment, 'Sandbox');
  });
});

describe('refresh, as for a notification', () => {
  const refreshed = (apple: ReturnType<typeof fakeApple>, now = NOW) =>
    refresh(db, appleBilling(appStore, { fetcher: apple.fetcher }), TRANSACTION, now);

  test('a purchase the phone never handed over goes to the account it names', async () => {
    const token = await storeToken(db, 'b');
    assert.equal(await refreshed(fakeApple(active(NOW + DAY, token))), true);
    assert.equal(await hasPlus(db, 'b', NOW), true);
  });

  test('one naming no account waits for a phone to hand it over', async () => {
    assert.equal(await refreshed(fakeApple(active(NOW + DAY, null))), true);
    assert.deepEqual(subscriptions(), []);
  });

  test('a refund ends Plus', async () => {
    const token = await storeToken(db, 'a');
    await claimFor('a', fakeApple(active(NOW + 300 * DAY, token)));
    await refreshed(fakeApple(statuses({ status: 5, transaction: transaction(NOW + 300 * DAY, token) })));
    assert.equal(await hasPlus(db, 'a', NOW), false);
  });

  test('false while Apple can’t be asked, so Apple sends it again', async () => {
    assert.equal(await refreshed(fakeApple(new Error('no answer'))), false);
  });
});

describe('bringUpToDate', () => {
  /** Account a's subscription as last checked. */
  function kept(activeUntil: number, renews: boolean, checkedAt: number) {
    db.raw
      .prepare(
        `INSERT INTO subscription (original_transaction_id, account_id, product_id, environment, active_until, renews, checked_at)
         VALUES (?, 'a', 'dailygoals.plus.monthly', 'Production', ?, ?, ?)`,
      )
      .run('2000000000000001', activeUntil, renews ? 1 : 0, checkedAt);
  }
  const upToDate = (apple: ReturnType<typeof fakeApple>, now = NOW) =>
    bringUpToDate(db, { apple: appleBilling(appStore, { fetcher: apple.fetcher }) }, 'a', now);

  test('one giving Plus is asked about once a day', async () => {
    kept(NOW + 10 * DAY, true, NOW - HOUR);
    const quiet = fakeApple();
    await upToDate(quiet);
    assert.equal(quiet.calls.length, 0);

    const apple = fakeApple(statuses({ status: 5, transaction: transaction(NOW + 10 * DAY, null) }));
    await upToDate(apple, NOW + DAY);
    assert.equal(apple.calls.length, 2); // the transaction, then its subscription
    assert.equal(await hasPlus(db, 'a', NOW + DAY), false);
  });

  test('one that was to renew is asked about the moment it runs out, so a renewal keeps Plus', async () => {
    kept(NOW - 1000, true, NOW - 10 * HOUR);
    const apple = fakeApple(active(NOW + 30 * DAY, null));
    await upToDate(apple);
    assert.equal(apple.calls.length, 2);
    assert.equal(await hasPlus(db, 'a', NOW), true);
  });

  test('while Apple retries the charge, hourly', async () => {
    kept(NOW - DAY, true, NOW - 30 * 60 * 1000);
    const quiet = fakeApple();
    await upToDate(quiet);
    assert.equal(quiet.calls.length, 0);
    const apple = fakeApple(statuses({ status: 3, transaction: transaction(NOW - DAY, null) }));
    await upToDate(apple, NOW + HOUR);
    assert.equal(apple.calls.length, 2);
  });

  test('one that ended for good isn’t asked about, nor anything while the key isn’t set', async () => {
    kept(NOW - DAY, false, NOW - 2 * DAY);
    const quiet = fakeApple();
    await upToDate(quiet);
    db.raw.prepare('UPDATE subscription SET renews = 1, active_until = ?').run(NOW - 61 * DAY);
    await upToDate(quiet);
    await bringUpToDate(db, {}, 'a', NOW + 5 * DAY);
    assert.equal(quiet.calls.length, 0);
  });

  test('Apple unavailable keeps what was known', async () => {
    kept(NOW + DAY, true, NOW - 2 * DAY);
    await upToDate(fakeApple(new Error('no answer')));
    assert.equal(await hasPlus(db, 'a', NOW), true);
  });
});

describe('plusStatus', () => {
  test('without Plus: the free tries not yet used', async () => {
    await reserve(db, 'a', 'review', NOW);
    const status = await plusStatus(db, 'a', NOW);
    assert.equal(status.token, await storeToken(db, 'a'));
    assert.deepEqual(
      { ...status, token: undefined },
      {
        token: undefined,
        plus: null,
        left: 20,
        reviews_left: 30,
        resets_at: Date.UTC(2027, 0, 1),
        free: { program: true, review: false, paste: true, photo: true, workout: true },
      },
    );
  });

  test('with Plus: the plan, and this month’s requests left', async () => {
    const token = await storeToken(db, 'a');
    await reserve(db, 'a', 'paste', NOW - 30 * DAY);
    await claimFor('a', fakeApple(active(NOW + 200 * DAY, token, { autoRenewStatus: 0 })));
    await reserve(db, 'a', 'program', NOW - 20 * DAY); // last month
    await reserve(db, 'a', 'program', NOW - HOUR);
    await reserve(db, 'a', 'review', NOW);
    await reserve(db, 'a', 'workout', NOW);
    const status = await plusStatus(db, 'a', NOW);
    assert.deepEqual(status.plus, {
      product: 'dailygoals.plus.yearly',
      until: NOW + 200 * DAY,
      renews: false,
      store: 'apple',
    });
    assert.equal(status.left, 18);
    assert.equal(status.reviews_left, 29);
    assert.deepEqual(status.free, { program: false, review: false, paste: false, photo: true, workout: false });
  });
});

describe('Lifetime', () => {
  const bought = (token: string | null, more = {}) => fakeApple(transactionInfo(lifetime(token, more)));

  test('gives Plus for good, with nothing to renew', async () => {
    const token = await storeToken(db, 'a');
    assert.equal(await claimFor('a', bought(token)), 'ok');
    assert.equal(await hasPlus(db, 'a', NOW + 40 * 365 * DAY), true);
    const status = await plusStatus(db, 'a', NOW);
    assert.deepEqual(status.plus, { product: 'dailygoals.plus.lifetime', until: FOREVER, renews: false, store: 'apple' });
    assert.equal(status.left, 20);
    assert.equal('renewing' in status, false);
  });

  test('comes before a subscription, and says that one still renews until it’s cancelled', async () => {
    const token = await storeToken(db, 'a');
    await claimFor('a', fakeApple(active(NOW + 20 * DAY, token)));
    await claimFor('a', bought(token));
    const status = await plusStatus(db, 'a', NOW);
    assert.equal(status.plus?.product, 'dailygoals.plus.lifetime');
    assert.deepEqual(status.renewing, { product: 'dailygoals.plus.yearly', until: NOW + 20 * DAY, store: 'apple' });

    await claimFor('a', fakeApple(active(NOW + 20 * DAY, token, { autoRenewStatus: 0 })));
    assert.equal('renewing' in (await plusStatus(db, 'a', NOW)), false);
  });

  test('refunded, it ends, and a subscription still paid for gives Plus again', async () => {
    const token = await storeToken(db, 'a');
    await claimFor('a', fakeApple(active(NOW + 20 * DAY, token)));
    await claimFor('a', bought(token));
    const refund = fakeApple(transactionInfo(lifetime(token, { revocationDate: NOW })));
    assert.equal(await refresh(db, appleBilling(appStore, { fetcher: refund.fetcher }), '2000000000000009', NOW), true);
    assert.equal((await plusStatus(db, 'a', NOW)).plus?.product, 'dailygoals.plus.yearly');
    db.raw.prepare('DELETE FROM subscription WHERE product_id = ?').run('dailygoals.plus.yearly');
    assert.equal(await hasPlus(db, 'a', NOW), false);
  });

  test('a refund Apple takes back gives Plus again', async () => {
    const token = await storeToken(db, 'a');
    await claimFor('a', bought(token, { revocationDate: NOW }));
    assert.equal(await hasPlus(db, 'a', NOW), false);
    await claimFor('a', bought(token));
    assert.equal(await hasPlus(db, 'a', NOW), true);
  });

  test('stays with the account it was bought for', async () => {
    const token = await storeToken(db, 'a');
    assert.equal(await claimFor('b', bought(token)), 'in_use');
    assert.equal(await hasPlus(db, 'a', NOW), true);
    assert.equal(await hasPlus(db, 'b', NOW), false);
  });
});

describe('deleting the account', () => {
  test('takes its subscriptions with it', async () => {
    const token = await storeToken(db, 'a');
    await claimFor('a', fakeApple(active(NOW + DAY, token)));
    db.raw.prepare('DELETE FROM account WHERE id = ?').run('a');
    assert.deepEqual(subscriptions(), []);
  });

  test('a subscription still running goes to the account made after, when it hands it over', async () => {
    const token = await storeToken(db, 'a');
    await claimFor('a', fakeApple(active(NOW + DAY, token)));
    db.raw.prepare('DELETE FROM account WHERE id = ?').run('a');
    assert.equal(await claimFor('b', fakeApple(active(NOW + DAY, token))), 'ok');
    assert.equal(await hasPlus(db, 'b', NOW), true);
  });
});
