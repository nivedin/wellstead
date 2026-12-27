import assert from 'node:assert/strict';
import { test } from 'node:test';

import { adminAccountDetail, adminAccounts, setAiBlocked } from './admin';
import { migratedD1 } from './test-d1';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 18, 12);
const MONTH = Date.UTC(2026, 11, 1);

/** Ann: Google and Apple, two phones, Plus on Google Play, AI this month and last. Ben: Apple, Plus in the sandbox, AI off. */
function twoAccounts() {
  const db = migratedD1();
  db.raw.exec(`
    INSERT INTO account (id, google_sub, email, name, given_name, created_at, updated_at) VALUES
      ('b', 'none:b', 'ben@example.com', 'Ben Carter', 'Ben', ${NOW - DAY}, ${NOW - DAY}),
      ('a', 'google-a', 'ann@example.com', 'Ann Lee', 'Ann', ${NOW - 30 * DAY}, ${NOW - 30 * DAY});
    INSERT INTO identity (provider, subject, account_id, email, created_at) VALUES
      ('apple', 'apple-a', 'a', 'ann@example.com', ${NOW - 2 * DAY}),
      ('apple', 'apple-b', 'b', 'ben@example.com', ${NOW - DAY});
    INSERT INTO session (token_hash, account_id, created_at, used_at) VALUES
      ('t1', 'a', ${NOW - 30 * DAY}, ${NOW - 3 * DAY}),
      ('t2', 'a', ${NOW - 2 * DAY}, ${NOW - 60_000});
    INSERT INTO ai_request (account_id, kind, created_at, plus) VALUES
      ('a', 'program', ${MONTH - 1}, 0),
      ('a', 'review', ${MONTH}, 1),
      ('a', 'paste', ${NOW - 1000}, 1);
    INSERT INTO ai_report (account_id, kind, reason, answer, created_at) VALUES
      ('a', 'review', 'other', 'An answer', ${NOW - 500});
    INSERT INTO subscription (original_transaction_id, account_id, product_id, environment, active_until, renews, checked_at, store) VALUES
      ('lapsed', 'a', 'plus.monthly', 'Production', ${NOW - DAY}, 0, ${NOW - 2 * DAY}, 'apple'),
      ('paid', 'a', 'plus.monthly', 'Production', ${NOW + 20 * DAY}, 1, ${NOW - DAY}, 'google'),
      ('test', 'b', 'plus.monthly', 'Sandbox', ${NOW + DAY}, 1, ${NOW - DAY}, 'apple');
    UPDATE account SET ai_blocked_at = ${NOW - 5000} WHERE id = 'b';
  `);
  return db;
}

test('lists every account oldest first, with how it signs in, its last use, Plus and AI use', async () => {
  assert.deepEqual(await adminAccounts(twoAccounts(), NOW), [
    {
      id: 'a',
      name: 'Ann Lee',
      email: 'ann@example.com',
      providers: ['google', 'apple'],
      createdAt: NOW - 30 * DAY,
      seenAt: NOW - 60_000,
      sessions: 2,
      plus: { store: 'google', activeUntil: NOW + 20 * DAY, renews: true, sandbox: false },
      aiThisMonth: 2,
      aiReports: 1,
      aiBlockedAt: null,
    },
    {
      id: 'b',
      name: 'Ben Carter',
      email: 'ben@example.com',
      providers: ['apple'],
      createdAt: NOW - DAY,
      seenAt: null,
      sessions: 0,
      plus: { store: 'apple', activeUntil: NOW + DAY, renews: true, sandbox: true },
      aiThisMonth: 0,
      aiReports: 0,
      aiBlockedAt: NOW - 5000,
    },
  ]);
});

test('turns Claude off for an account, keeping when it was first turned off, and back on', async () => {
  const db = twoAccounts();
  const blockedAt = async () => (await adminAccounts(db, NOW)).find((a) => a.id === 'a')?.aiBlockedAt;
  assert.equal(await setAiBlocked(db, 'a', true, NOW), true);
  assert.equal(await setAiBlocked(db, 'a', true, NOW + 1000), true);
  assert.equal(await blockedAt(), NOW);
  assert.equal(await setAiBlocked(db, 'a', false, NOW + 2000), true);
  assert.equal(await blockedAt(), null);
  assert.equal(await setAiBlocked(db, 'nobody', true, NOW), false);
});

test("an account's details: phones, sign-ins, every subscription, AI by kind and its reports", async () => {
  assert.deepEqual(await adminAccountDetail(twoAccounts(), 'a', NOW), {
    sessions: [
      { createdAt: NOW - 2 * DAY, usedAt: NOW - 60_000 },
      { createdAt: NOW - 30 * DAY, usedAt: NOW - 3 * DAY },
    ],
    identities: [
      { provider: 'google', email: 'ann@example.com', createdAt: NOW - 30 * DAY },
      { provider: 'apple', email: 'ann@example.com', createdAt: NOW - 2 * DAY },
    ],
    subscriptions: [
      { store: 'google', productId: 'plus.monthly', sandbox: false, activeUntil: NOW + 20 * DAY, renews: true, checkedAt: NOW - DAY },
      { store: 'apple', productId: 'plus.monthly', sandbox: false, activeUntil: NOW - DAY, renews: false, checkedAt: NOW - 2 * DAY },
    ],
    revenueCatId: null,
    ai: [
      { kind: 'review', thisMonth: 1, allTime: 1 },
      { kind: 'program', thisMonth: 0, allTime: 1 },
      { kind: 'paste', thisMonth: 1, allTime: 1 },
      { kind: 'photo', thisMonth: 0, allTime: 0 },
      { kind: 'workout', thisMonth: 0, allTime: 0 },
    ],
    lastAiAt: NOW - 1000,
    reports: [{ kind: 'review', reason: 'other', answer: 'An answer', createdAt: NOW - 500 }],
  });
});

test('names what RevenueCat knows an account by only once it has a purchase', async () => {
  const db = twoAccounts();
  db.raw.exec("UPDATE account SET store_token = 'token-' || id");
  assert.equal((await adminAccountDetail(db, 'a', NOW))?.revenueCatId, null);
  db.raw.exec(`UPDATE subscription SET revenuecat_at = ${NOW} WHERE original_transaction_id = 'paid'`);
  assert.equal((await adminAccountDetail(db, 'a', NOW))?.revenueCatId, 'token-a');
  assert.equal((await adminAccountDetail(db, 'b', NOW))?.revenueCatId, null);
});

test('no details for an account that does not exist', async () => {
  assert.equal(await adminAccountDetail(twoAccounts(), 'nobody', NOW), null);
});

test('an account with nothing but itself has empty details', async () => {
  const detail = await adminAccountDetail(twoAccounts(), 'b', NOW);
  assert.deepEqual([detail?.sessions, detail?.reports, detail?.lastAiAt], [[], [], null]);
  assert.deepEqual(detail?.ai.map((k) => k.allTime), [0, 0, 0, 0, 0]);
});
