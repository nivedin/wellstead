import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import { link, signInWith, unlink, type Store } from './accounts';
import { applyMigrations, openTestD1, type TestDb } from './test-d1';
import { apple, google, NOW } from './test-tokens';

/**
 * The deploy migrates D1 first and the new Worker starts after, so for a while the Worker from before
 * runs on 0002. Its SQL, as it was at 7fd44de, must keep working, and a rollback to it must too.
 */
const OLD = {
  upsert: `INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (google_sub) DO UPDATE SET
       email = excluded.email, name = excluded.name, given_name = excluded.given_name,
       photo = excluded.photo, updated_at = excluded.updated_at
     RETURNING id, email, name, given_name, photo`,
  insertSession: 'INSERT INTO session (token_hash, account_id, created_at, used_at) VALUES (?, ?, ?, ?)',
  sweepSessions: `DELETE FROM session WHERE account_id = ?1 AND (used_at < ?2 OR token_hash NOT IN (
         SELECT token_hash FROM session WHERE account_id = ?1 ORDER BY used_at DESC LIMIT ?3))`,
  authenticate: `SELECT account.id, account.email, account.name, account.given_name, account.photo, session.used_at
     FROM session JOIN account ON account.id = session.account_id WHERE session.token_hash = ?`,
  touchSession: 'UPDATE session SET used_at = ? WHERE token_hash = ?',
  signOut: 'DELETE FROM session WHERE token_hash = ?',
  signOutAll: 'DELETE FROM session WHERE account_id = ?',
  deleteSessions: 'DELETE FROM session WHERE account_id = ?',
  deleteAccount: 'DELETE FROM account WHERE id = ?',
};

/** The old Worker's sign-in: the upsert, then its session batch. */
async function oldSignIn(db: TestDb, sub: string, email: string, id = crypto.randomUUID()) {
  const account = await db
    .prepare(OLD.upsert)
    .bind(id, sub, email, `Name ${sub}`, `Given ${sub}`, null, NOW, NOW)
    .first<{ id: string; email: string }>();
  assert.ok(account);
  await db.batch([
    db.prepare(OLD.insertSession).bind(`session-${id}-${Math.random()}`, account.id, NOW, NOW),
    db.prepare(OLD.sweepSessions).bind(account.id, NOW - 90 * 86_400_000, 20),
  ]);
  return account.id;
}

const oldDelete = (db: TestDb, id: string) =>
  db.batch([db.prepare(OLD.deleteSessions).bind(id), db.prepare(OLD.deleteAccount).bind(id)]);

const rows = (db: TestDb, query: string, ...values: string[]) => db.raw.prepare(query).all(...values).map((r) => ({ ...r }));
/** An account as 0001 made it; later migrations only add to it. */
const ACCOUNT = 'SELECT id, google_sub, email, name, given_name, photo, created_at, updated_at FROM account ORDER BY id';
const noStore: Store = { closeIfEmpty: async () => true, reopen: async () => {}, destroy: async () => {} };

let db: TestDb;
let accountsBefore: unknown[];
let sessionsBefore: unknown[];

beforeEach(() => {
  db = openTestD1();
  applyMigrations(db, 1);
  // Three Google accounts and four phones, as production holds them.
  for (const [id, sub, email] of [
    ['acc-1', '1001', 'one@gmail.com'],
    ['acc-2', '1002', 'two@gmail.com'],
    ['acc-3', '1003', ''],
  ]) {
    db.raw
      .prepare('INSERT INTO account VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, sub, email, `Name ${sub}`, 'G', null, NOW - Number(sub), NOW);
  }
  for (const [hash, id] of [
    ['s1', 'acc-1'],
    ['s2', 'acc-1'],
    ['s3', 'acc-2'],
    ['s4', 'acc-3'],
  ]) {
    db.raw.prepare(OLD.insertSession).run(hash, id, NOW, NOW);
  }
  accountsBefore = rows(db, ACCOUNT);
  sessionsBefore = rows(db, 'SELECT * FROM session ORDER BY token_hash');
  // As D1 applies it: in a transaction, foreign keys on.
  applyMigrations(db, Infinity, 1);
});

describe('0002 on live data', () => {
  test('accounts and sessions are untouched, and each Google account has its identity', () => {
    assert.deepEqual(rows(db, ACCOUNT), accountsBefore);
    assert.deepEqual(rows(db, 'SELECT * FROM session ORDER BY token_hash'), sessionsBefore);
    assert.deepEqual(rows(db, 'SELECT provider, subject, account_id, email, created_at FROM identity ORDER BY subject'), [
      { provider: 'google', subject: '1001', account_id: 'acc-1', email: 'one@gmail.com', created_at: NOW - 1001 },
      { provider: 'google', subject: '1002', account_id: 'acc-2', email: 'two@gmail.com', created_at: NOW - 1002 },
      { provider: 'google', subject: '1003', account_id: 'acc-3', email: '', created_at: NOW - 1003 },
    ]);
    assert.deepEqual(rows(db, 'PRAGMA foreign_key_check'), []);
  });

  test('a migration that fails leaves the old schema whole', () => {
    const fresh = openTestD1();
    applyMigrations(fresh, 1);
    fresh.raw.exec('CREATE TABLE used_nonce (x)'); // makes 0002 fail part way
    assert.throws(() => applyMigrations(fresh, Infinity, 1));
    assert.deepEqual(rows(fresh, `SELECT name FROM sqlite_master WHERE name IN ('identity', 'account_google_identity')`), []);
  });
});

describe('the Worker from before, on 0002', () => {
  test('a new Google user: the trigger gives the account its identity', async () => {
    const id = await oldSignIn(db, '2001', 'new@gmail.com');
    assert.deepEqual(rows(db, 'SELECT provider, subject, account_id, email FROM identity WHERE subject = ?', '2001'), [
      { provider: 'google', subject: '2001', account_id: id, email: 'new@gmail.com' },
    ]);
    // And the new Worker signs in to that same account.
    assert.equal(await signInWith(db, google('2001'), NOW + 1), id);
  });

  test('a returning user keeps their id and gains no second identity', async () => {
    assert.equal(await oldSignIn(db, '1001', 'renamed@gmail.com'), 'acc-1');
    assert.equal(rows(db, `SELECT * FROM identity WHERE subject = '1001'`).length, 1);
    assert.equal(rows(db, 'SELECT * FROM account').length, 3);
  });

  test('authenticate, touching a session, and signing out still work', async () => {
    const found = await db.prepare(OLD.authenticate).bind('s1').first<{ id: string }>();
    assert.equal(found?.id, 'acc-1');
    await db.prepare(OLD.touchSession).bind(NOW + 1, 's1').run();
    await db.prepare(OLD.signOut).bind('s1').run();
    await db.prepare(OLD.signOutAll).bind('acc-2').run();
    assert.deepEqual(rows(db, 'SELECT token_hash FROM session ORDER BY token_hash'), [{ token_hash: 's2' }, { token_hash: 's4' }]);
  });

  test('Delete Account takes the identity with it', async () => {
    await oldDelete(db, 'acc-1');
    assert.deepEqual(rows(db, `SELECT * FROM identity WHERE account_id = 'acc-1'`), []);
    assert.deepEqual(rows(db, 'PRAGMA foreign_key_check'), []);
  });

  test('the new Worker signs every existing Google user in to the same account', async () => {
    for (const [id, sub] of [
      ['acc-1', '1001'],
      ['acc-2', '1002'],
      ['acc-3', '1003'],
    ]) {
      assert.equal(await signInWith(db, google(sub), NOW + 1), id);
    }
    assert.equal(rows(db, 'SELECT * FROM account').length, 3);
  });
});

describe('an account the Worker from before made without an identity row', () => {
  test('is adopted at its next Google sign-in, keeping its id', async () => {
    db.raw.prepare(`DELETE FROM identity WHERE account_id = 'acc-3'`).run();
    assert.equal(await signInWith(db, google('1003'), NOW + 1), 'acc-3');
    assert.deepEqual(rows(db, `SELECT provider, subject FROM identity WHERE account_id = 'acc-3'`), [
      { provider: 'google', subject: '1003' },
    ]);
    // Its identity is as old as the account, so it stays the first way in.
    assert.equal(rows(db, `SELECT created_at FROM identity WHERE account_id = 'acc-3'`)[0].created_at, NOW - 1003);
    assert.equal(rows(db, 'SELECT * FROM account').length, 3);
  });

  test('is adopted when another account adds that Google account', async () => {
    db.raw.prepare(`DELETE FROM identity WHERE account_id = 'acc-3'`).run();
    const a = await signInWith(db, apple('a1'), NOW);
    // acc-3 holds content in this store, so it's refused rather than made a second time.
    const store: Store = { closeIfEmpty: async () => false, reopen: async () => {}, destroy: async () => {} };
    assert.deepEqual(await link(db, store, a, google('1003'), NOW + 1), { ok: false, code: 'in_use' });
    assert.deepEqual(rows(db, `SELECT account_id FROM identity WHERE subject = '1003'`), [{ account_id: 'acc-3' }]);
  });
});

describe('rolled back to the Worker from before', () => {
  test('after Google moved to an Apple-first account, the old sign-in lands there', async () => {
    const a = await signInWith(db, apple('a1'), NOW);
    assert.deepEqual(await link(db, noStore, a, google('1002'), NOW + 1), { ok: true });
    assert.equal(rows(db, `SELECT * FROM account WHERE id = 'acc-2'`).length, 0);
    assert.equal(await oldSignIn(db, '1002', 'two@gmail.com'), a);
  });

  test('after Google was removed, the old sign-in makes a fresh account (expected)', async () => {
    await link(db, noStore, 'acc-1', apple('a1'), NOW);
    assert.deepEqual(await unlink(db, 'acc-1', 'google', google('1001'), NOW + 1), { ok: true, refreshToken: null });
    const id = await oldSignIn(db, '1001', 'one@gmail.com');
    assert.notEqual(id, 'acc-1');
    // And the new Worker, back again, finds that one by its identity.
    assert.equal(await signInWith(db, google('1001'), NOW + 2), id);
  });

  test('an Apple-only account’s placeholder matches no Google user, and its phones stay signed in', async () => {
    const a = await signInWith(db, apple('a1'), NOW);
    db.raw.prepare(OLD.insertSession).run('apple-phone', a, NOW, NOW);
    const id = await oldSignIn(db, '3001', 'x@gmail.com');
    assert.notEqual(id, a);
    assert.equal((await db.prepare(OLD.authenticate).bind('apple-phone').first<{ id: string }>())?.id, a);
    assert.equal(rows(db, `SELECT google_sub FROM account WHERE id = ?`, a)[0].google_sub, `none:${a}`);
  });
});

describe('0005 on live data', () => {
  test('requests made so far are free tries, and no account has a subscription or store token yet', () => {
    const before = openTestD1();
    applyMigrations(before, 4);
    before.raw
      .prepare(`INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
                VALUES ('acc-1', '1001', '', 'N', 'G', NULL, ?, ?)`)
      .run(NOW, NOW);
    before.raw.prepare(`INSERT INTO ai_request (account_id, kind, created_at) VALUES ('acc-1', 'review', ?)`).run(NOW);
    applyMigrations(before, Infinity, 4);
    assert.deepEqual(rows(before, 'SELECT account_id, kind, created_at, plus FROM ai_request'), [
      { account_id: 'acc-1', kind: 'review', created_at: NOW, plus: 0 },
    ]);
    assert.deepEqual(rows(before, 'SELECT store_token FROM account'), [{ store_token: null }]);
    assert.deepEqual(rows(before, 'SELECT * FROM subscription'), []);
  });
});

describe('0006 on live data', () => {
  test('subscriptions there already are Apple’s, and the Worker from before still saves them', () => {
    const before = openTestD1();
    applyMigrations(before, 5);
    before.raw
      .prepare(`INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
                VALUES ('acc-1', '1001', '', 'N', 'G', NULL, ?, ?)`)
      .run(NOW, NOW);
    const save = `INSERT INTO subscription (original_transaction_id, account_id, product_id, environment, active_until, renews, checked_at)
                  VALUES (?, 'acc-1', 'dailygoals.plus.yearly', 'Production', ?, 1, ?)`;
    before.raw.prepare(save).run('2000000000000001', NOW + 1, NOW);
    applyMigrations(before, Infinity, 5);
    before.raw.prepare(save).run('2000000000000009', NOW + 2, NOW);
    assert.deepEqual(rows(before, 'SELECT original_transaction_id, store FROM subscription ORDER BY 1'), [
      { original_transaction_id: '2000000000000001', store: 'apple' },
      { original_transaction_id: '2000000000000009', store: 'apple' },
    ]);
    assert.throws(() =>
      before.raw.prepare(`UPDATE subscription SET store = 'stripe' WHERE original_transaction_id = '2000000000000001'`).run(),
    );
  });
});

describe('0007 on live data', () => {
  test('no account has Claude turned off, and the Worker from before still makes accounts and counts requests', () => {
    const before = openTestD1();
    applyMigrations(before, 6);
    const add = `INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
                 VALUES (?, ?, '', 'N', 'G', NULL, ?, ?)`;
    before.raw.prepare(add).run('acc-1', '1001', NOW, NOW);
    applyMigrations(before, Infinity, 6);
    before.raw.prepare(add).run('acc-2', '1002', NOW, NOW);
    before.raw.prepare(`INSERT INTO ai_request (account_id, kind, created_at) VALUES ('acc-2', 'paste', ?)`).run(NOW);
    assert.deepEqual(rows(before, 'SELECT id, ai_blocked_at FROM account ORDER BY id'), [
      { id: 'acc-1', ai_blocked_at: null },
      { id: 'acc-2', ai_blocked_at: null },
    ]);
    assert.throws(() =>
      before.raw
        .prepare(`INSERT INTO ai_report (account_id, kind, reason, answer, created_at) VALUES ('acc-1', 'program', 'rude', '{}', ?)`)
        .run(NOW),
    );
  });
});
