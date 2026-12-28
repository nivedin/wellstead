import {
  BATCH_CHARS,
  isSyncRow,
  PUSH_LIMIT,
  ROW_CHARS,
  summaryTables,
  type DataSummary,
  type Identity,
  type Profile,
  type SyncRequest,
  type SyncResponse,
  type SyncRow,
} from '../lib/sync-protocol';
import { dropOrphanHearts } from './heart';
import { addLibraryExercises } from './migrations';
import { getSchedule } from './schedule';
import { exclusive, transaction } from './transaction';
import { workoutKey } from './transfer';
import type { Db } from './types';
import { dropOrphanReviews } from './workout-review';

/** Every table that syncs, by its key. The migration that records their changes lists the same. */
export const syncedTables = new Map([
  ['exercise', 'id'],
  ['template_folder', 'id'],
  ['template', 'id'],
  ['template_exercise', 'id'],
  ['template_set', 'id'],
  ['workout', 'id'],
  ['workout_exercise', 'id'],
  ['workout_set', 'id'],
  ['water', 'id'],
  ['protein', 'id'],
  ['body_weight', 'id'],
  ['schedule', 'id'],
  ['setting', 'key'],
]);

/** Settings that stay on this phone. Changing these needs a migration that remakes the setting triggers. */
const localSettings = [
  'onboarded',
  'health_connected',
  'background_steps_asked',
  'health_write',
  'health_write_since',
  'health_heart',
  'voice_logging',
  'today_choice',
  'trainer',
];
const notLocal = `key NOT IN (${localSettings.map((k) => `'${k}'`).join(', ')})`;

/** Hands the server a request and resolves with its answer. Throws when it can't be reached. */
export type Send = (request: SyncRequest) => Promise<SyncResponse>;

export type Account = {
  email: string;
  name: string;
  photo: string | null;
  /** Where this phone is in the server's history. */
  cursor: number;
  /** The server's count of the times the account's data was replaced, or null before the first sync. */
  epoch: number | null;
  /** When a sync last finished, or null before the first. */
  synced_at: number | null;
  /** The ways into the account, as the server last said. Empty until it has, after an update. */
  identities: Identity[];
};

export async function getAccount(db: Db): Promise<Account | null> {
  const row = await db.getFirstAsync<Omit<Account, 'identities'> & { identities: string }>(
    'SELECT email, name, photo, cursor, epoch, synced_at, identities FROM account',
  );
  return row && { ...row, identities: readIdentities(row.identities) };
}

function readIdentities(json: string): Identity[] {
  try {
    const list: unknown = JSON.parse(json);
    return Array.isArray(list)
      ? list.filter(
          (i): i is Identity =>
            typeof i === 'object' &&
            i !== null &&
            (i.provider === 'google' || i.provider === 'apple') &&
            typeof i.email === 'string',
        )
      : [];
  } catch {
    return [];
  }
}

/** What the server says the account is now: its profile, and the ways into it. One statement. */
export async function setAccountDetails(
  db: Db,
  { profile, identities }: { profile: Pick<Profile, 'email' | 'name' | 'photo'>; identities: Identity[] },
): Promise<void> {
  await db.runAsync(
    'UPDATE account SET email = ?, name = ?, photo = ?, identities = ? WHERE id = 1',
    profile.email,
    profile.name,
    profile.photo,
    JSON.stringify(identities),
  );
}

/** Rows changed here that the server hasn't got yet. */
export async function countUnsent(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM (SELECT DISTINCT tbl, row_id FROM sync_change)',
  );
  return row?.n ?? 0;
}

export async function localSummary(db: Db): Promise<DataSummary> {
  const count = async (tables: readonly string[]) => {
    let n = 0;
    for (const table of tables) {
      n += (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE deleted_at IS NULL`))!.n;
    }
    return n;
  };
  return {
    workouts: await count(summaryTables.workouts),
    templates: await count(summaryTables.templates),
    weigh_ins: await count(summaryTables.weigh_ins),
    drinks: await count(summaryTables.drinks),
  };
}

/**
 * Signs this phone in with `profile`. With `sendAll`, everything here goes to the account at the
 * next sync, joining whatever it already has.
 */
export async function startAccount(db: Db, profile: Who, { sendAll }: { sendAll: boolean }): Promise<void> {
  await transaction(db, () => insertAccount(db, profile, sendAll));
}

/** Who is signing in, and the ways into their account when the server has said. */
type Who = Pick<Profile, 'email' | 'name' | 'photo'> & { identities?: Identity[] };

async function insertAccount(db: Db, profile: Who, sendAll: boolean) {
  await clearAccount(db);
  await db.runAsync(
    'INSERT INTO account (id, email, name, photo, identities) VALUES (1, ?, ?, ?, ?)',
    profile.email,
    profile.name,
    profile.photo,
    JSON.stringify(profile.identities ?? []),
  );
  if (!sendAll) return;
  for (const [table, key] of syncedTables) {
    await db.runAsync(
      `INSERT INTO sync_change (tbl, row_id) SELECT ?, ${key} FROM ${table} ${only[table] ?? ''}`,
      table,
    );
  }
}

/**
 * Signs this phone in with `profile` and clears what's here to make way for what the account has.
 * That comes with the next syncs, from the start and a request at a time, while the app is used;
 * a lost connection leaves it part of the way, and the next sync carries on from there.
 */
export async function restoreFromAccount(db: Db, profile: Who): Promise<void> {
  await withoutForeignKeys(db, async () => {
    await removeSyncedData(db);
    await insertAccount(db, profile, false);
    // Library exercises edited here went with the rest. The account's own edits of them arrive newer.
    await addLibraryExercises(db);
  });
}

/** Rows not worth sending: this phone's own settings, and library exercises as every phone has them. */
const only: Record<string, string> = {
  setting: `WHERE ${notLocal}`,
  exercise: 'WHERE NOT (is_custom = 0 AND updated_at = 0)',
};

/** Everything the account has, as `fetchAll` brings it. */
export type Fetched = { rows: SyncRow[]; cursor: number; epoch?: number };

/**
 * Signs this phone in with `profile`, replacing everything here with what the account has, all of
 * it, fetched first so a lost connection can't leave the phone half-empty. With `keepSince`, rows
 * made here after then and not yet sent stay, and go to the account at the next sync.
 */
export async function replaceWithAccount(db: Db, profile: Who, account: Fetched, keepSince?: number): Promise<void> {
  await withoutForeignKeys(db, async () => {
    const kept = keepSince === undefined ? [] : await madeSince(db, keepSince);
    await removeSyncedData(db);
    await insertAccount(db, profile, false);
    await applyRows(db, account.rows);
    await applyRows(db, kept, { ours: true });
    await db.runAsync(
      'UPDATE account SET cursor = ?, epoch = ?, synced_at = ?',
      account.cursor,
      account.epoch ?? null,
      Date.now(),
    );
    // Exercises the library gained since the account's phones last updated; sent at the next sync.
    await addLibraryExercises(db);
    // Every workout is here now, so heart rate without one has none to come back to.
    await dropOrphanHearts(db);
    await dropOrphanReviews(db);
  });
}

/** Unsent rows first made after `since`, and unsent settings, which have no such date. */
async function madeSince(db: Db, since: number): Promise<SyncRow[]> {
  const changed = await db.getAllAsync<{ tbl: string; row_id: string }>('SELECT DISTINCT tbl, row_id FROM sync_change');
  return (await readRows(db, changed)).filter((row) => row.tbl === 'setting' || Number(row.data.created_at) > since);
}

/**
 * Before this phone's data joins an account's: removes the finished workouts here that the account
 * already has, by name and start minute, as two phones that imported the same file both hold.
 */
export async function dropCopies(db: Db, rows: SyncRow[]): Promise<void> {
  const theirs = new Map<string, string>();
  for (const row of rows) {
    const { name, started_at, ended_at, deleted_at } = row.data;
    if (row.tbl !== 'workout' || deleted_at != null || ended_at == null) continue;
    theirs.set(workoutKey(String(name), Number(started_at)), row.id);
  }
  if (theirs.size === 0) return;
  const mine = await db.getAllAsync<{ id: string; name: string; started_at: number }>(
    'SELECT id, name, started_at FROM workout WHERE deleted_at IS NULL AND ended_at IS NOT NULL',
  );
  const copies = mine.flatMap((w) => {
    const theirId = theirs.get(workoutKey(w.name, w.started_at));
    return theirId !== undefined && theirId !== w.id ? [{ id: w.id, theirId }] : [];
  });
  if (copies.length === 0) return;
  await transaction(db, async () => {
    for (const { id, theirId } of copies) {
      await db.runAsync(
        'DELETE FROM workout_set WHERE workout_exercise_id IN (SELECT id FROM workout_exercise WHERE workout_id = ?)',
        id,
      );
      await db.runAsync('DELETE FROM workout_exercise WHERE workout_id = ?', id);
      await db.runAsync('DELETE FROM workout WHERE id = ?', id);
      // Heart rate and AI Review never sync, so the account's copy can't bring them: they move to that copy here.
      await db.runAsync('UPDATE OR IGNORE workout_heart SET workout_id = ? WHERE workout_id = ?', theirId, id);
      await db.runAsync('DELETE FROM workout_heart WHERE workout_id = ?', id);
      await db.runAsync('UPDATE OR IGNORE workout_review SET workout_id = ? WHERE workout_id = ?', theirId, id);
      await db.runAsync('DELETE FROM workout_review WHERE workout_id = ?', id);
      await db.runAsync('UPDATE OR IGNORE health_by_watch SET workout_id = ? WHERE workout_id = ?', theirId, id);
      await db.runAsync('DELETE FROM health_by_watch WHERE workout_id = ?', id);
    }
  });
}

/**
 * Before this phone's data joins an account's: of two weekly plans one stays, whole, as some days of each make a week
 * nobody planned. It's the one first planned longest ago: a phone just set up has only the week it was started with.
 * A day whose template has been deleted is a rest day, so a plan of only those is none.
 */
export async function keepOneWeek(db: Db, rows: SyncRow[]): Promise<void> {
  const theirs = rows.filter((row) => row.tbl === 'schedule').map((row) => row.data);
  const gone = new Set(rows.filter((row) => row.tbl === 'template' && row.data.deleted_at != null).map((row) => row.id));
  const mine = await db.getAllAsync<{ id: string; created_at: number }>('SELECT id, created_at FROM schedule');
  if (!theirs.some((day) => day.deleted_at == null && !gone.has(String(day.template_id)))) return;
  if ((await getSchedule(db)).size === 0) return;
  // Signed in to this account before: it's one plan already, and each day's later change stands.
  const known = new Set(theirs.map((day) => day.id));
  if (mine.some((day) => known.has(day.id))) return;
  const since = (days: { created_at?: unknown }[]) => Math.min(...days.map((day) => Number(day.created_at)));
  if (since(theirs) <= since(mine)) {
    await transaction(db, async () => void (await db.runAsync('DELETE FROM schedule WHERE id IS NOT NULL')));
    return;
  }
  const now = Date.now();
  await transaction(db, async () => {
    for (const day of theirs) {
      const created = Number(day.created_at);
      await db.runAsync(
        'INSERT INTO schedule (id, weekday, template_id, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?)',
        String(day.id),
        Number(day.weekday),
        String(day.template_id),
        created,
        Math.max(now, Number(day.updated_at) + 1),
        // Gone since it was planned: the streak would ask the weeks already trained for both plans.
        created,
      );
    }
  });
}

/** Signs this phone out. Unless `keepData`, the phone is left as if just installed. */
export async function endAccount(db: Db, { keepData }: { keepData: boolean }): Promise<void> {
  await withoutForeignKeys(db, async () => {
    await clearAccount(db);
    // What Claude may read was this person's answer: whoever signs in next is asked.
    await db.runAsync("DELETE FROM setting WHERE key IN ('ai_allow', 'ai_heart')");
    if (keepData) return;
    await removeSyncedData(db);
    await db.runAsync('DELETE FROM workout_heart WHERE workout_id IS NOT NULL');
    await db.runAsync('DELETE FROM workout_review WHERE workout_id IS NOT NULL');
    // `health_by_watch` stays, ids and nothing else: signing in again brings the same workouts back, and Apple Health has
    // the watch's already.
    // Their databases go once nothing on screen has them: see `client-db.ts`.
    await db.runAsync('DELETE FROM client WHERE id IS NOT NULL');
    await db.runAsync("DELETE FROM setting WHERE key IN ('onboarded', 'trainer')");
    await addLibraryExercises(db);
  });
}

/**
 * The WHERE clauses matter: without one SQLite empties a table in one go, telling no change
 * listener, and screens showing the account wouldn't notice it had gone.
 */
async function clearAccount(db: Db) {
  await db.runAsync('DELETE FROM account WHERE id = 1');
  await db.runAsync('DELETE FROM sync_change WHERE id > 0');
}

/** Everything a person made here, and the weekly reviews made from it. The library stays, as it is on every phone. */
async function removeSyncedData(db: Db) {
  for (const [table] of syncedTables) await db.runAsync(`DELETE FROM ${table} ${only[table] ?? ''}`);
  await db.runAsync('DELETE FROM weekly_review WHERE week_start IS NOT NULL');
}

/** Every row the account has, page by page. */
export async function fetchAll(send: Send): Promise<Fetched> {
  let rows: SyncRow[] = [];
  let cursor = 0;
  let epoch: number | undefined;
  for (;;) {
    const response = await send({ cursor, changes: [], epoch: null });
    // Replaced from another phone between two pages: the earlier ones are of what was there before.
    if (cursor > 0 && response.epoch !== epoch) {
      rows = [];
      cursor = 0;
      continue;
    }
    epoch = response.epoch;
    rows.push(...response.changes);
    cursor = response.cursor;
    if (!response.more) return { rows, cursor, epoch };
  }
}

/**
 * Sends what changed here and takes in what changed elsewhere, until both sides agree. Safe to
 * stop at any point: what wasn't confirmed is sent again, and the newer row always wins.
 */
export async function sync(db: Db, send: Send): Promise<void> {
  for (;;) {
    // Read in turn, so rows a transaction hasn't committed yet aren't sent.
    const out = await exclusive(db, async () => {
      const account = await getAccount(db);
      if (!account) return null;
      const queued = await db.getAllAsync<Queued>(
        `SELECT tbl, row_id, MAX(id) AS last FROM sync_change GROUP BY tbl, row_id ORDER BY MIN(id) LIMIT ?`,
        PUSH_LIMIT,
      );
      return { account, queued, ...push(queued, await readRows(db, queued)) };
    });
    if (!out) return;
    const { account, unsent } = out;
    const response = await send({ cursor: account.cursor, changes: out.changes, epoch: account.epoch });

    // The account was replaced from another phone, and the server took nothing in. This phone
    // takes what the account has now, keeping only what was made here since it last synced.
    if (account.epoch !== null && response.epoch !== undefined && response.epoch !== account.epoch) {
      const all = await fetchAll(send);
      if (await getAccount(db)) await replaceWithAccount(db, account, all, account.synced_at ?? 0);
      continue;
    }

    // With nothing coming in there's no row to come before its own: switching the checks off and on again would only cut
    // short whatever the screens are reading.
    const write = response.changes.length > 0 ? withoutForeignKeys : transaction;
    await write(db, async () => {
      // Signed out while the request was out: its answer belongs to no one now.
      if (!(await getAccount(db))) return;
      await applyRows(db, response.changes);
      for (const change of unsent) {
        // Changes made since the row was read stay, to go next time.
        await db.runAsync(
          'DELETE FROM sync_change WHERE tbl = ? AND row_id = ? AND id <= ?',
          change.tbl,
          change.row_id,
          change.last,
        );
      }
      await db.runAsync(
        'UPDATE account SET cursor = ?, epoch = ?, synced_at = ?',
        response.cursor,
        response.epoch ?? account.epoch,
        Date.now(),
      );
    });
    if (!response.more && out.queued.length < PUSH_LIMIT && unsent.length === out.queued.length) {
      // Caught up: a restore after signing in has brought back every workout it will, so heart rate
      // still without one belongs to none. Never before, as the rows arrive over many syncs.
      await dropOrphanHearts(db);
      await dropOrphanReviews(db);
      return;
    }
  }
}

type Queued = { tbl: string; row_id: string; last: number };

/**
 * The rows of one request, oldest change first, and the changes it answers for. It stops at
 * `BATCH_CHARS`, so the server never finds it too large, and the rest go with the next. A row the
 * server wouldn't take is left out and its change answered for, so it can't hold up the others.
 */
function push(queued: Queued[], rows: SyncRow[]): { changes: SyncRow[]; unsent: Queued[] } {
  const found = new Map(rows.map((row) => [`${row.tbl} ${row.id}`, row]));
  const changes: SyncRow[] = [];
  const unsent: Queued[] = [];
  let chars = 0;
  for (const change of queued) {
    // A row deleted outright has nothing to send.
    const row = found.get(`${change.tbl} ${change.row_id}`);
    if (row) {
      const size = JSON.stringify(row.data).length;
      if (!isSyncRow(row) || size > ROW_CHARS) {
        console.warn(`Left out a ${row.tbl} row the server wouldn't take`);
      } else {
        if (changes.length > 0 && chars + size > BATCH_CHARS) break;
        chars += size;
        changes.push(row);
      }
    }
    unsent.push(change);
  }
  return { changes, unsent };
}

async function readRows(db: Db, changes: { tbl: string; row_id: string }[]): Promise<SyncRow[]> {
  const rows: SyncRow[] = [];
  for (const [table, key] of syncedTables) {
    const all = changes.filter((c) => c.tbl === table).map((c) => c.row_id);
    // In pieces, as SQLite takes only so many values in one statement.
    for (let i = 0; i < all.length; i += PUSH_LIMIT) {
      const ids = all.slice(i, i + PUSH_LIMIT);
      const found = await db.getAllAsync<Record<string, unknown> & { updated_at: number }>(
        `SELECT * FROM ${table} WHERE ${key} IN (${ids.map(() => '?').join(', ')})`,
        ...ids,
      );
      for (const data of found) rows.push({ tbl: table, id: String(data[key]), updated_at: data.updated_at, data });
    }
  }
  return rows;
}

type Value = string | number | null;

/** What a set counts in whole numbers: the watches can't read a workout with anything else. */
const whole = new Set(['reps', 'seconds']);

/**
 * How many values one statement carries: SQLite takes 32,766. A page of one table goes in one
 * statement, as each is a turn on the one connection, taken behind whatever the screens are reading.
 */
const VALUES_LIMIT = 30_000;

/**
 * Writes rows over older ones here. Rows from the server don't count as changes to send back;
 * `ours` do. A row this version of the app can't store is left out, so it can't hold up the rest.
 *
 * Rows of a table go in many to a statement: an account's whole history arrives at sign-in, and
 * one statement a row took the better part of a minute. Their order doesn't matter, as each is a
 * different row and the foreign key checks are off.
 */
async function applyRows(db: Db, rows: SyncRow[], { ours = false } = {}): Promise<void> {
  const before = (await db.getFirstAsync<{ id: number | null }>('SELECT MAX(id) AS id FROM sync_change'))?.id ?? 0;
  const columns = new Map<string, Set<string>>();
  // By table and the columns sent, which differ between versions of the app.
  const batches = new Map<string, { tbl: string; key: string; names: string[]; rows: Incoming[] }>();
  for (const row of rows) {
    const key = syncedTables.get(row.tbl);
    // A table from a newer version of the app, which this one can't hold.
    if (!key) continue;
    // Every phone sends a row under its own key and date. One that says otherwise inside would get past
    // the checks made on the outside, here and on the server, and couldn't be sent back.
    if (row.data[key] !== row.id || row.data.updated_at !== row.updated_at) continue;
    if (row.tbl === 'setting' && localSettings.includes(row.id)) continue;
    if (!columns.has(row.tbl)) {
      const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${row.tbl})`);
      columns.set(row.tbl, new Set(info.map((c) => c.name)));
    }
    const known = columns.get(row.tbl)!;
    const entries = Object.entries(row.data).filter(([column]) => known.has(column));
    const names = entries.map(([column]) => column);
    const values = entries.map(([column, value]): Value => {
      // A phone not updated yet can still send the half rep an import kept.
      if (typeof value === 'number') return whole.has(column) ? Math.trunc(value) : value;
      return typeof value === 'string' ? value : null;
    });
    const sent = `${row.tbl} ${names.join(' ')}`;
    if (!batches.has(sent)) batches.set(sent, { tbl: row.tbl, key, names, rows: [] });
    batches.get(sent)!.rows.push({ id: row.id, updated_at: row.updated_at, values });
  }

  for (const { tbl, key, names, rows: all } of batches.values()) {
    const write = (some: Incoming[]) =>
      db.runAsync(
        `INSERT INTO ${tbl} (${names.join(', ')}) VALUES ${some.map(() => `(${names.map(() => '?').join(', ')})`).join(', ')}
         ON CONFLICT (${key}) DO UPDATE SET ${names.map((c) => `${c} = excluded.${c}`).join(', ')}
         WHERE excluded.updated_at > ${tbl}.updated_at`,
        ...some.flatMap((row) => row.values),
      );
    // The statement that tidies up after takes two values a row.
    const size = Math.max(1, Math.floor(VALUES_LIMIT / Math.max(names.length, 2)));
    for (let i = 0; i < all.length; i += size) {
      let stored = all.slice(i, i + size);
      try {
        await write(stored);
      } catch {
        // One of them can't be stored, and the statement wrote none. One at a time finds which.
        const each = stored;
        stored = [];
        for (const row of each) {
          try {
            await write([row]);
            stored.push(row);
          } catch (error) {
            // Only the one statement is undone; the transaction carries on.
            console.warn(`Left out a ${tbl} row this version can't store`, error);
          }
        }
      }
      if (ours || stored.length === 0) continue;
      // The trigger counted those writes as changes here; they aren't, unless a row has moved on since.
      await db.runAsync(
        `WITH taken (row_id, updated_at) AS (VALUES ${stored.map(() => '(?, ?)').join(', ')})
         DELETE FROM sync_change WHERE id > ? AND tbl = ? AND EXISTS (
           SELECT 1 FROM taken JOIN ${tbl} AS here ON here.${key} = taken.row_id
           WHERE taken.row_id = sync_change.row_id AND here.updated_at = taken.updated_at)`,
        ...stored.flatMap((row) => [row.id, row.updated_at]),
        before,
        tbl,
      );
    }
  }
}

/** A row on its way in: its values in the order of the columns it's batched under. */
type Incoming = { id: string; updated_at: number; values: Value[] };

/**
 * A transaction with the foreign key checks off: rows arrive in the order they were last written,
 * so a set can come before its exercise. SQLite only changes this outside a transaction, and the
 * queue keeps any other from being open.
 */
async function withoutForeignKeys(db: Db, task: () => Promise<void>): Promise<void> {
  await exclusive(db, async () => {
    await db.execAsync('PRAGMA foreign_keys = OFF');
    try {
      await db.withTransactionAsync(task);
    } finally {
      await db.execAsync('PRAGMA foreign_keys = ON');
    }
  });
}
