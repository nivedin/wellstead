import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import {
  accountView,
  deleteAccount,
  link,
  needsRefreshToken,
  saveRefreshToken,
  signInWith,
  unlink,
  useNonce,
  type Store,
} from './accounts';
import { verifyApple } from './proof';
import { migratedD1, type TestDb } from './test-d1';
import { apple, APPLE_CLIENT, appleKeys, appleProof, google, NOW } from './test-tokens';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Each account's content, the accounts whose storage is closed, and those whose storage was destroyed,
 * with what D1 held then.
 */
function fakeStore(db: TestDb) {
  const content = new Set<string>();
  const closed = new Set<string>();
  const destroyed: { id: string; accountRowsLeft: number }[] = [];
  const store: Store = {
    closeIfEmpty: async (id) => {
      if (content.has(id)) return false;
      closed.add(id);
      return true;
    },
    reopen: async (id) => void closed.delete(id),
    destroy: async (id) => {
      closed.add(id);
      destroyed.push({ id, accountRowsLeft: count(db, 'SELECT COUNT(*) AS n FROM account WHERE id = ?', id) });
    },
  };
  return { store, content, closed, destroyed };
}

const count = (db: TestDb, query: string, ...values: (string | number)[]) =>
  Number((db.raw.prepare(query).get(...values) as { n: number }).n);

const account = (db: TestDb, id: string) =>
  db.raw.prepare('SELECT * FROM account WHERE id = ?').get(id) as
    | { id: string; google_sub: string; email: string; name: string; given_name: string; photo: string | null }
    | undefined;

const identities = (db: TestDb, accountId: string) =>
  db.raw
    .prepare('SELECT provider, subject, email, refresh_token FROM identity WHERE account_id = ? ORDER BY provider')
    .all(accountId)
    .map((r) => ({ ...r }));

const addSession = (db: TestDb, accountId: string, hash: string) =>
  db.raw.prepare('INSERT INTO session (token_hash, account_id, created_at, used_at) VALUES (?, ?, ?, ?)').run(hash, accountId, NOW, NOW);

/** Everything in D1 but nonces, to show nothing changed. */
const snapshot = (db: TestDb) => ({
  account: db.raw.prepare('SELECT * FROM account ORDER BY id').all(),
  identity: db.raw.prepare('SELECT * FROM identity ORDER BY provider, subject').all(),
  session: db.raw.prepare('SELECT * FROM session ORDER BY token_hash').all(),
});

/** Records every batch's per-statement changes. */
function recording(db: TestDb) {
  const batches: number[][] = [];
  const batch = db.batch;
  db.batch = async (statements) => {
    const results = await batch(statements);
    batches.push(results.map((r) => r.meta.changes));
    return results;
  };
  return batches;
}

let db: TestDb;
beforeEach(() => {
  db = migratedD1();
});

describe('signInWith', () => {
  test('a new Google account: account, identity, and google_sub mirrors the subject', async () => {
    const id = await signInWith(db, google('111'), NOW);
    assert.deepEqual(
      { ...account(db, id) },
      {
        id,
        google_sub: '111',
        email: '111@gmail.com',
        name: 'Name 111',
        given_name: 'Given 111',
        photo: 'https://example.com/111.png',
        created_at: NOW,
        updated_at: NOW,
        // Made when Plus is first asked about.
        store_token: null,
        // Set by hand, for an account that misuses Claude.
        ai_blocked_at: null,
      },
    );
    assert.deepEqual(identities(db, id), [{ provider: 'google', subject: '111', email: '111@gmail.com', refresh_token: null }]);
  });

  test('a new Apple account: google_sub holds the placeholder, profile from the token email and the sent name', async () => {
    const id = await signInWith(db, apple('a1', { name: 'Sam Lee', givenName: 'Sam' }), NOW);
    const row = account(db, id)!;
    assert.equal(row.google_sub, `none:${id}`);
    assert.equal(row.email, 'a1@privaterelay.appleid.com');
    assert.equal(row.name, 'Sam Lee');
    assert.equal(row.given_name, 'Sam');
    assert.equal(row.photo, null);
    assert.deepEqual(identities(db, id), [
      { provider: 'apple', subject: 'a1', email: 'a1@privaterelay.appleid.com', refresh_token: null },
    ]);
  });

  test('returning with Google: the same account, the profile and identity email follow Google', async () => {
    const id = await signInWith(db, google('111'), NOW);
    const again = await signInWith(db, google('111', { email: 'new@gmail.com', name: 'New', givenName: 'N', photo: null }), NOW + 1);
    assert.equal(again, id);
    const row = account(db, id)!;
    assert.deepEqual([row.email, row.name, row.given_name, row.photo], ['new@gmail.com', 'New', 'N', null]);
    assert.equal(identities(db, id)[0].email, 'new@gmail.com');
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM account'), 1);
  });

  test('returning with Apple fills only what is empty, and never blanks the identity email', async () => {
    const id = await signInWith(db, apple('a1', { email: '' }), NOW);
    await signInWith(db, apple('a1', { email: 'late@icloud.com', name: 'Sam Lee', givenName: 'Sam' }), NOW + 1);
    let row = account(db, id)!;
    assert.deepEqual([row.email, row.name, row.given_name], ['late@icloud.com', 'Sam Lee', 'Sam']);

    await signInWith(db, apple('a1', { email: '', name: 'Other', givenName: 'O' }), NOW + 2);
    row = account(db, id)!;
    assert.deepEqual([row.email, row.name, row.given_name], ['late@icloud.com', 'Sam Lee', 'Sam']);
    assert.equal(identities(db, id)[0].email, 'late@icloud.com');
  });

  test('never matches by email', async () => {
    const a = await signInWith(db, google('111', { email: 'same@example.com' }), NOW);
    const b = await signInWith(db, apple('a1', { email: 'same@example.com' }), NOW);
    assert.notEqual(a, b);
  });

  test('another request made the identity between the lookup and the insert: one account, and that one', async () => {
    db.beforeNextBatch = () => {
      db.raw.exec(`INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
                   VALUES ('other', 'none:other', '', '', '', NULL, 0, 0)`);
      db.raw.exec(`INSERT INTO identity (provider, subject, account_id, created_at) VALUES ('apple', 'a1', 'other', 0)`);
    };
    const id = await signInWith(db, apple('a1'), NOW);
    assert.equal(id, 'other');
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM account'), 1);
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM identity'), 1);
  });
});

describe('link', () => {
  let f: ReturnType<typeof fakeStore>;
  beforeEach(() => {
    f = fakeStore(db);
  });

  test('L1: already on this account: refreshes, and answers ok', async () => {
    const a = await signInWith(db, google('111'), NOW);
    assert.deepEqual(await link(db, f.store, a, google('111', { name: 'Renamed' }), NOW + 1), { ok: true });
    assert.equal(account(db, a)!.name, 'Renamed');
    assert.equal(identities(db, a).length, 1);
  });

  test('L2: the account already has another of this provider', async () => {
    const a = await signInWith(db, google('111'), NOW);
    const before = snapshot(db);
    assert.deepEqual(await link(db, f.store, a, google('222'), NOW), { ok: false, code: 'has_provider' });
    assert.deepEqual(snapshot(db), before);
  });

  test('L3: Apple, new to the server, added to a Google account: Google keeps the profile', async () => {
    const a = await signInWith(db, google('111'), NOW);
    assert.deepEqual(await link(db, f.store, a, apple('a1', { name: 'Apple Name', givenName: 'A' }), NOW), { ok: true });
    assert.deepEqual(
      identities(db, a).map((i) => i.provider),
      ['apple', 'google'],
    );
    const row = account(db, a)!;
    assert.deepEqual([row.google_sub, row.email, row.name], ['111', '111@gmail.com', 'Name 111']);
  });

  test('L3: Google, new to the server, added to an Apple account: mirror set, Google takes the profile', async () => {
    const a = await signInWith(db, apple('a1', { name: 'Sam' }), NOW);
    assert.deepEqual(await link(db, f.store, a, google('111'), NOW), { ok: true });
    const row = account(db, a)!;
    assert.deepEqual([row.google_sub, row.email, row.name, row.photo], ['111', '111@gmail.com', 'Name 111', 'https://example.com/111.png']);
    assert.deepEqual((await accountView(db, a))!.identities.map((i) => i.provider), ['apple', 'google']);
  });

  test('L4: moved from an empty account that keeps another identity: it stays, mirrors swap', async () => {
    const a = await signInWith(db, apple('a1'), NOW);
    const b = await signInWith(db, google('111'), NOW);
    await link(db, f.store, b, apple('a2'), NOW);
    addSession(db, b, 'b-phone');

    assert.deepEqual(await link(db, f.store, a, google('111'), NOW + 1), { ok: true });
    assert.equal(account(db, a)!.google_sub, '111');
    assert.equal(account(db, b)!.google_sub, `none:${b}`);
    assert.deepEqual(identities(db, a).map((i) => i.subject), ['a1', '111']);
    assert.deepEqual(identities(db, b).map((i) => i.subject), ['a2']);
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM session WHERE account_id = ?', b), 1);
    assert.deepEqual(f.destroyed, []);
    // Closed while it was decided, and open again as it stays.
    assert.deepEqual([...f.closed], []);
  });

  test('L5: moved from an empty account with nothing else: it, its sessions and then its storage go', async () => {
    const a = await signInWith(db, google('111', { name: '', givenName: '' }), NOW);
    const b = await signInWith(db, apple('a1', { name: 'Sam Lee', givenName: 'Sam' }), NOW);
    await saveRefreshToken(db, 'a1', 'apple-refresh', NOW);
    addSession(db, b, 'b-phone-1');
    addSession(db, b, 'b-phone-2');
    addSession(db, a, 'a-phone');

    assert.deepEqual(await link(db, f.store, a, apple('a1'), NOW + 1), { ok: true });
    assert.equal(account(db, b), undefined);
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM session WHERE account_id = ?', b), 0);
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM session WHERE account_id = ?', a), 1);
    // Storage only once the account row was gone, and it stays closed.
    assert.deepEqual(f.destroyed, [{ id: b, accountRowsLeft: 0 }]);
    assert.deepEqual([...f.closed], [b]);
    assert.deepEqual(identities(db, a).find((i) => i.provider === 'apple'), {
      provider: 'apple',
      subject: 'a1',
      email: 'a1@privaterelay.appleid.com',
      refresh_token: 'apple-refresh',
    });
    // Apple gave the name once, to B; it fills A's blanks. Google's mirror and email stay.
    const row = account(db, a)!;
    assert.deepEqual([row.name, row.given_name, row.google_sub, row.email], ['Sam Lee', 'Sam', '111', '111@gmail.com']);
    assert.deepEqual(db.raw.prepare('PRAGMA foreign_key_check').all(), []);
  });

  test('L5 with Google: the old account goes and the mirror moves with the identity', async () => {
    const a = await signInWith(db, apple('a1'), NOW);
    const b = await signInWith(db, google('111'), NOW);
    assert.deepEqual(await link(db, f.store, a, google('111'), NOW + 1), { ok: true });
    assert.equal(account(db, b), undefined);
    assert.equal(account(db, a)!.google_sub, '111');
    assert.deepEqual(f.destroyed, [{ id: b, accountRowsLeft: 0 }]);
  });

  test('what the account that goes pays for moves too, and RevenueCat hears of it anew', async () => {
    const a = await signInWith(db, apple('a1'), NOW);
    const b = await signInWith(db, google('111'), NOW);
    const add = db.raw.prepare(
      `INSERT INTO subscription (original_transaction_id, account_id, product_id, environment, active_until, renews, checked_at, revenuecat_at)
       VALUES (?, ?, 'dailygoals.plus.yearly', 'Production', ?, 1, ?, ?)`,
    );
    db.raw.prepare('UPDATE account SET store_token = ? WHERE id = ?').run('token-b', b);
    add.run('1', b, NOW + 300 * DAY, NOW, NOW);
    assert.deepEqual(await link(db, f.store, a, google('111'), NOW + 1), { ok: true });
    assert.equal(account(db, b), undefined);
    assert.deepEqual(
      db.raw.prepare('SELECT account_id, active_until, revenuecat_at FROM subscription').all().map((r) => ({ ...r })),
      [{ account_id: a, active_until: NOW + 300 * DAY, revenuecat_at: null }],
    );
    assert.deepEqual(
      db.raw.prepare('SELECT customer FROM revenuecat_forget').all().map((r) => ({ ...r })),
      [{ customer: 'token-b' }],
    );
  });

  test('what it pays for stays with it while something else still signs in to it', async () => {
    const a = await signInWith(db, apple('a1'), NOW);
    const b = await signInWith(db, apple('b1'), NOW);
    assert.deepEqual(await link(db, f.store, b, google('111'), NOW), { ok: true });
    db.raw
      .prepare(
        `INSERT INTO subscription (original_transaction_id, account_id, product_id, environment, active_until, renews, checked_at)
         VALUES ('1', ?, 'dailygoals.plus.yearly', 'Production', ?, 1, ?)`,
      )
      .run(b, NOW + 300 * DAY, NOW);
    assert.deepEqual(await link(db, f.store, a, google('111'), NOW + 1), { ok: true });
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM subscription WHERE account_id = ?', b), 1);
  });

  test('in_use: the other account has content: nothing changes, nothing is destroyed', async () => {
    const a = await signInWith(db, apple('a1'), NOW);
    const b = await signInWith(db, google('111'), NOW);
    f.content.add(b);
    const before = snapshot(db);
    assert.deepEqual(await link(db, f.store, a, google('111'), NOW + 1), { ok: false, code: 'in_use' });
    assert.deepEqual(snapshot(db), before);
    assert.deepEqual(f.destroyed, []);
    assert.deepEqual([...f.closed], []);
  });

  test('a move that fails opens the other account again', async () => {
    const a = await signInWith(db, google('111'), NOW);
    const b = await signInWith(db, apple('a1'), NOW);
    // A gains another Apple identity meanwhile, so the move breaks UNIQUE (account_id, provider).
    db.beforeNextBatch = () => {
      db.raw
        .prepare(`INSERT INTO identity (provider, subject, account_id, email, created_at) VALUES ('apple', 'a2', ?, '', ?)`)
        .run(a, NOW);
    };
    assert.deepEqual(await link(db, f.store, a, apple('a1'), NOW + 1), { ok: false, code: 'has_provider' });
    assert.notEqual(account(db, b), undefined);
    assert.deepEqual([...f.closed], []);
    assert.deepEqual(f.destroyed, []);
  });

  test('a moved identity counts as added when it moved', async () => {
    const b = await signInWith(db, google('111'), NOW);
    const a = await signInWith(db, apple('a1'), NOW + 5);
    await link(db, f.store, a, google('111'), NOW + 10);
    assert.equal(account(db, b), undefined);
    // Google came to A after Apple, so it can't take Apple away.
    assert.deepEqual(await unlink(db, a, 'apple', google('111'), NOW + 11), { ok: false, code: 'not_allowed' });
  });

  test('moved meanwhile: the batch changes nothing, and the retry answers for where it is now', async () => {
    const a = await signInWith(db, apple('a1', { name: 'A' }), NOW);
    const b = await signInWith(db, google('111'), NOW);
    const c = await signInWith(db, apple('c-apple'), NOW);
    f.content.add(c);
    db.raw
      .prepare(
        `INSERT INTO subscription (original_transaction_id, account_id, product_id, environment, active_until, renews, checked_at)
         VALUES ('1', ?, 'dailygoals.plus.yearly', 'Production', ?, 1, ?)`,
      )
      .run(b, NOW + 300 * DAY, NOW);
    const batches = recording(db);
    db.beforeNextBatch = () => {
      db.raw.prepare(`UPDATE identity SET account_id = ? WHERE subject = '111'`).run(c);
      db.raw.prepare(`UPDATE account SET google_sub = 'none:' || id WHERE id = ?`).run(b);
      db.raw.prepare(`UPDATE account SET google_sub = '111' WHERE id = ?`).run(c);
    };
    const aBefore = { ...account(db, a) };
    // B as the other request leaves it.
    const bBefore = { ...account(db, b), google_sub: `none:${b}` };

    assert.deepEqual(await link(db, f.store, a, google('111'), NOW + 1), { ok: false, code: 'in_use' });
    assert.deepEqual(batches, [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0]]);
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM subscription WHERE account_id = ?', b), 1);
    assert.deepEqual({ ...account(db, a) }, aBefore);
    assert.deepEqual({ ...account(db, b) }, bBefore);
    assert.equal(account(db, c)!.google_sub, '111');
    assert.deepEqual(identities(db, c).map((i) => i.subject), ['c-apple', '111']);
    assert.deepEqual(f.destroyed, []);
    // B was closed for a move that didn't happen, and stays: open again.
    assert.deepEqual([...f.closed], []);
  });

  test('a link that keeps racing gives up rather than loop', async () => {
    const a = await signInWith(db, apple('a1'), NOW);
    const b = await signInWith(db, google('111'), NOW);
    const c = await signInWith(db, google('333'), NOW);
    // Every batch finds the identity elsewhere.
    const original = db.batch;
    db.batch = async (s) => {
      const owner = db.raw.prepare(`SELECT account_id FROM identity WHERE subject = '111'`).get() as { account_id: string };
      db.raw.prepare(`UPDATE identity SET account_id = ? WHERE subject = '111'`).run(owner.account_id === b ? c : b);
      return original(s);
    };
    await assert.rejects(link(db, f.store, a, google('111'), NOW));
  });
});

describe('unlink', () => {
  test('not linked', async () => {
    const a = await signInWith(db, google('111'), NOW);
    assert.deepEqual(await unlink(db, a, 'apple', google('111'), NOW), { ok: false, code: 'not_linked' });
  });

  test('the last way in stays, and nothing changes', async () => {
    const a = await signInWith(db, google('111'), NOW);
    const before = snapshot(db);
    assert.deepEqual(await unlink(db, a, 'google', google('111'), NOW + 1), { ok: false, code: 'last' });
    assert.deepEqual(snapshot(db), before);
  });

  test('Google: the mirror goes back to the placeholder, the photo goes, the email becomes Apple’s', async () => {
    const a = await signInWith(db, google('111'), NOW);
    await link(db, fakeStore(db).store, a, apple('a1'), NOW + 1);
    assert.deepEqual(await unlink(db, a, 'google', google('111'), NOW + 2), { ok: true, refreshToken: null });
    const row = account(db, a)!;
    assert.deepEqual([row.google_sub, row.photo, row.email, row.name], [`none:${a}`, null, 'a1@privaterelay.appleid.com', 'Name 111']);
    assert.deepEqual(identities(db, a).map((i) => i.provider), ['apple']);
  });

  test('Apple: returns its refresh token to withdraw, and keeps a profile email that was Google’s', async () => {
    const a = await signInWith(db, google('111'), NOW);
    await link(db, fakeStore(db).store, a, apple('a1'), NOW + 1);
    await saveRefreshToken(db, 'a1', 'apple-refresh', NOW);
    assert.deepEqual(await unlink(db, a, 'apple', apple('a1'), NOW + 2), { ok: true, refreshToken: 'apple-refresh' });
    assert.equal(account(db, a)!.email, '111@gmail.com');
    assert.equal(account(db, a)!.google_sub, '111');
  });

  test('a way in added later can’t take away the first; the first can take it away', async () => {
    const a = await signInWith(db, google('111'), NOW);
    await link(db, fakeStore(db).store, a, apple('a1'), NOW + 1);
    const before = snapshot(db);
    assert.deepEqual(await unlink(db, a, 'google', apple('a1'), NOW + 2), { ok: false, code: 'not_allowed' });
    assert.deepEqual(snapshot(db), before);
    assert.deepEqual(await unlink(db, a, 'apple', google('111'), NOW + 2), { ok: true, refreshToken: null });
    assert.deepEqual(identities(db, a).map((i) => i.provider), ['google']);
  });

  test('a proof of an identity on another account proves nothing here', async () => {
    const a = await signInWith(db, google('111'), NOW);
    await link(db, fakeStore(db).store, a, apple('a1'), NOW + 1);
    await signInWith(db, google('999'), NOW - 1);
    assert.deepEqual(await unlink(db, a, 'apple', google('999'), NOW + 2), { ok: false, code: 'not_allowed' });
    assert.equal(identities(db, a).length, 2);
  });

  test('two at once leave one', async () => {
    const a = await signInWith(db, google('111'), NOW);
    await link(db, fakeStore(db).store, a, apple('a1'), NOW + 1);
    addSession(db, a, 'phone');
    const results = await Promise.all([
      unlink(db, a, 'google', google('111'), NOW + 2),
      unlink(db, a, 'apple', apple('a1'), NOW + 2),
    ]);
    assert.deepEqual(
      results.map((r) => r.ok),
      [true, false],
    );
    assert.equal(identities(db, a).length, 1);
    // Sessions aren't tied to identities.
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM session WHERE account_id = ?', a), 1);
  });
});

describe('deleteAccount', () => {
  test('storage goes first and stays closed; when D1 fails, it opens again for the account still there', async () => {
    const f = fakeStore(db);
    const a = await signInWith(db, google('111'), NOW);
    db.beforeNextBatch = () => {
      throw new Error('D1 down');
    };
    await assert.rejects(deleteAccount(db, f.store, a), /D1 down/);
    assert.notEqual(account(db, a), undefined);
    assert.deepEqual([...f.closed], []);

    await deleteAccount(db, f.store, a);
    assert.equal(account(db, a), undefined);
    assert.deepEqual([...f.closed], [a]);
  });
});

describe('useNonce', () => {
  test('once only', async () => {
    assert.equal(await useNonce(db, 'h1', NOW + 1000, NOW), true);
    assert.equal(await useNonce(db, 'h1', NOW + 1000, NOW), false);
  });

  test('kept until its token can no longer verify, forgotten after', async () => {
    const proof = await appleProof();
    const proven = (await verifyApple(proof, appleKeys, APPLE_CLIENT, NOW))!;
    assert.equal(await useNonce(db, proven.nonceHash, proven.usableUntil, NOW), true);

    // Up to and at usableUntil, a replay is caught.
    assert.equal(await useNonce(db, proven.nonceHash, proven.usableUntil, proven.usableUntil), false);
    // Only after it is the row purged, and by then the token itself is refused.
    const later = proven.usableUntil + 1;
    assert.equal(await useNonce(db, 'other', later + 1000, later), true);
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM used_nonce WHERE hash = ?', proven.nonceHash), 0);
    assert.equal(await verifyApple(proof, appleKeys, APPLE_CLIENT, later), null);
    // At every instant the token verifies, its nonce is still there.
    assert.equal(await verifyApple(proof, appleKeys, APPLE_CLIENT, proven.usableUntil - 60_001) !== null, true);
  });
});

describe('Apple refresh tokens', () => {
  test('needed when none is kept or the one kept is over a day old', async () => {
    await signInWith(db, apple('a1'), NOW);
    assert.equal(await needsRefreshToken(db, 'a1', NOW), true);
    assert.equal(await saveRefreshToken(db, 'a1', 'r', NOW), true);
    assert.equal(await needsRefreshToken(db, 'a1', NOW + DAY), false);
    assert.equal(await needsRefreshToken(db, 'a1', NOW + DAY + 1), true);
  });

  test('not saved once the identity is gone', async () => {
    assert.equal(await saveRefreshToken(db, 'gone', 'r', NOW), false);
    assert.equal(await needsRefreshToken(db, 'gone', NOW), true);
  });
});

describe('accountView', () => {
  test('profile and identities, in the order they were added', async () => {
    const a = await signInWith(db, apple('a1', { name: 'Sam' }), NOW);
    await link(db, fakeStore(db).store, a, google('111'), NOW + 5);
    assert.deepEqual(await accountView(db, a), {
      profile: { email: '111@gmail.com', name: 'Name 111', given_name: 'Given 111', photo: 'https://example.com/111.png' },
      identities: [
        { provider: 'apple', email: 'a1@privaterelay.appleid.com' },
        { provider: 'google', email: '111@gmail.com' },
      ],
    });
    assert.equal(await accountView(db, 'missing'), null);
  });
});
