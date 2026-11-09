import {
  PUSH_LIMIT,
  summaryTables,
  type DataSummary,
  type Profile,
  type SyncRequest,
  type SyncResponse,
  type SyncRow,
} from '../lib/sync-protocol';
import { addLibraryExercises } from './migrations';
import type { Db } from './types';

/** Every table that syncs, by its key. The migration that records their changes lists the same. */
const syncedTables = new Map([
  ['exercise', 'id'],
  ['template_folder', 'id'],
  ['template', 'id'],
  ['template_exercise', 'id'],
  ['template_set', 'id'],
  ['workout', 'id'],
  ['workout_exercise', 'id'],
  ['workout_set', 'id'],
  ['water', 'id'],
  ['body_weight', 'id'],
  ['schedule', 'id'],
  ['setting', 'key'],
]);

/** Settings that stay on this phone. Changing these needs a migration that remakes the setting triggers. */
const localSettings = ['onboarded', 'health_connected', 'background_steps_asked'];
const notLocal = `key NOT IN (${localSettings.map((k) => `'${k}'`).join(', ')})`;

/** Hands the server a request and resolves with its answer. Throws when it can't be reached. */
export type Send = (request: SyncRequest) => Promise<SyncResponse>;

export type Account = {
  email: string;
  name: string;
  photo: string | null;
  /** Where this phone is in the server's history. */
  cursor: number;
  /** When a sync last finished, or null before the first. */
  synced_at: number | null;
};

export async function getAccount(db: Db): Promise<Account | null> {
  return db.getFirstAsync<Account>('SELECT email, name, photo, cursor, synced_at FROM account');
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
export async function startAccount(db: Db, profile: Profile, { sendAll }: { sendAll: boolean }): Promise<void> {
  await db.withTransactionAsync(() => insertAccount(db, profile, sendAll));
}

async function insertAccount(db: Db, profile: Profile, sendAll: boolean) {
  await clearAccount(db);
  await db.runAsync(
    'INSERT INTO account (id, email, name, photo) VALUES (1, ?, ?, ?)',
    profile.email,
    profile.name,
    profile.photo,
  );
  if (!sendAll) return;
  for (const [table, key] of syncedTables) {
    await db.runAsync(`INSERT INTO sync_change (tbl, row_id) SELECT ?, ${key} FROM ${table} ${only[table] ?? ''}`, table);
  }
}

/** Rows not worth sending: this phone's own settings, and library exercises as every phone has them. */
const only: Record<string, string> = {
  setting: `WHERE ${notLocal}`,
  exercise: 'WHERE NOT (is_custom = 0 AND updated_at = 0)',
};

/**
 * Signs this phone in with `profile`, replacing everything here with the account's `rows`, all of
 * them, fetched first so a lost connection can't leave the phone half-empty.
 */
export async function replaceWithAccount(db: Db, profile: Profile, rows: SyncRow[], cursor: number): Promise<void> {
  await withoutForeignKeys(db, () =>
    db.withTransactionAsync(async () => {
      await removeSyncedData(db);
      await insertAccount(db, profile, false);
      await applyRows(db, rows);
      await db.runAsync('UPDATE account SET cursor = ?, synced_at = ?', cursor, Date.now());
      // Exercises the library gained since the account's phones last updated; sent at the next sync.
      await addLibraryExercises(db);
    }),
  );
}

/** Signs this phone out. Unless `keepData`, the phone is left as if just installed. */
export async function endAccount(db: Db, { keepData }: { keepData: boolean }): Promise<void> {
  await withoutForeignKeys(db, () =>
    db.withTransactionAsync(async () => {
      await clearAccount(db);
      if (keepData) return;
      await removeSyncedData(db);
      await db.runAsync("DELETE FROM setting WHERE key = 'onboarded'");
      await addLibraryExercises(db);
    }),
  );
}

/**
 * The WHERE clauses matter: without one SQLite empties a table in one go, telling no change
 * listener, and screens showing the account wouldn't notice it had gone.
 */
async function clearAccount(db: Db) {
  await db.runAsync('DELETE FROM account WHERE id = 1');
  await db.runAsync('DELETE FROM sync_change WHERE id > 0');
}

/** Everything a person made here. The library stays, as it is on every phone. */
async function removeSyncedData(db: Db) {
  for (const [table] of syncedTables) await db.runAsync(`DELETE FROM ${table} ${only[table] ?? ''}`);
}

/** Every row the account has, page by page. */
export async function fetchAll(send: Send): Promise<{ rows: SyncRow[]; cursor: number }> {
  const rows: SyncRow[] = [];
  let cursor = 0;
  for (;;) {
    const response = await send({ cursor, changes: [] });
    rows.push(...response.changes);
    cursor = response.cursor;
    if (!response.more) return { rows, cursor };
  }
}

/**
 * Sends what changed here and takes in what changed elsewhere, until both sides agree. Safe to
 * stop at any point: what wasn't confirmed is sent again, and the newer row always wins.
 */
export async function sync(db: Db, send: Send): Promise<void> {
  for (;;) {
    const account = await getAccount(db);
    if (!account) return;
    const unsent = await db.getAllAsync<{ tbl: string; row_id: string; last: number }>(
      `SELECT tbl, row_id, MAX(id) AS last FROM sync_change GROUP BY tbl, row_id ORDER BY MIN(id) LIMIT ?`,
      PUSH_LIMIT,
    );
    const response = await send({ cursor: account.cursor, changes: await readRows(db, unsent) });

    await withoutForeignKeys(db, () =>
      db.withTransactionAsync(async () => {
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
        await db.runAsync('UPDATE account SET cursor = ?, synced_at = ?', response.cursor, Date.now());
      }),
    );
    if (!response.more && unsent.length < PUSH_LIMIT) return;
  }
}

async function readRows(db: Db, changes: { tbl: string; row_id: string }[]): Promise<SyncRow[]> {
  const rows: SyncRow[] = [];
  for (const [table, key] of syncedTables) {
    const ids = changes.filter((c) => c.tbl === table).map((c) => c.row_id);
    if (ids.length === 0) continue;
    const found = await db.getAllAsync<Record<string, unknown> & { updated_at: number }>(
      `SELECT * FROM ${table} WHERE ${key} IN (${ids.map(() => '?').join(', ')})`,
      ...ids,
    );
    for (const data of found) rows.push({ tbl: table, id: String(data[key]), updated_at: data.updated_at, data });
  }
  return rows;
}

type Value = string | number | null;

/** Writes rows from the server over older ones here, without counting them as changes to send back. */
async function applyRows(db: Db, rows: SyncRow[]): Promise<void> {
  const before = (await db.getFirstAsync<{ id: number | null }>('SELECT MAX(id) AS id FROM sync_change'))?.id ?? 0;
  const columns = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = syncedTables.get(row.tbl);
    // A table from a newer version of the app, which this one can't hold.
    if (!key) continue;
    if (row.tbl === 'setting' && localSettings.includes(row.id)) continue;
    if (!columns.has(row.tbl)) {
      const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${row.tbl})`);
      columns.set(row.tbl, new Set(info.map((c) => c.name)));
    }
    const known = columns.get(row.tbl)!;
    const entries = Object.entries(row.data)
      .filter(([column]) => known.has(column))
      .map(([column, value]): [string, Value] => [column, typeof value === 'string' || typeof value === 'number' ? value : null]);
    const names = entries.map(([column]) => column);
    await db.runAsync(
      `INSERT INTO ${row.tbl} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})
       ON CONFLICT (${key}) DO UPDATE SET ${names.map((c) => `${c} = excluded.${c}`).join(', ')}
       WHERE excluded.updated_at > ${row.tbl}.updated_at`,
      ...entries.map(([, value]) => value),
    );
    // The trigger counted that write as a change here; it isn't one, unless the row has moved on since.
    await db.runAsync(
      `DELETE FROM sync_change WHERE id > ? AND tbl = ? AND row_id = ?
       AND (SELECT updated_at FROM ${row.tbl} WHERE ${key} = ?) = ?`,
      before,
      row.tbl,
      row.id,
      row.id,
      row.updated_at,
    );
  }
}

/**
 * Rows arrive in the order they were last written, so a set can come before its exercise; the
 * checks wait until all have landed. SQLite only changes this outside a transaction.
 */
async function withoutForeignKeys(db: Db, task: () => Promise<void>): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = OFF');
  try {
    await task();
  } finally {
    await db.execAsync('PRAGMA foreign_keys = ON');
  }
}
