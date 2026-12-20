import {
  BATCH_CHARS,
  hasData,
  isSyncRow,
  PULL_LIMIT,
  PUSH_LIMIT,
  ROW_CHARS,
  summaryTables,
  type DataSummary,
  type SyncRequest,
  type SyncResponse,
  type SyncRow,
} from '../../src/lib/sync-protocol';

type Value = string | number | null;

/** The SQL a user's store runs on: a Durable Object's database, or node:sqlite in tests. */
export type Sql = {
  all: <T>(query: string, ...params: Value[]) => T[];
  run: (query: string, ...params: Value[]) => void;
};

/**
 * One user's rows, each kept whole as JSON. `seq` orders every write, so a phone asks only for what
 * came after the last one it saw; `counter` hands it out and never goes back, even once rows are cleared.
 * `epoch` counts those clearings, so a phone holding rows from before one can tell.
 */
export const schema = `
CREATE TABLE IF NOT EXISTS counter (seq INTEGER NOT NULL);
INSERT INTO counter (seq) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM counter);
CREATE TABLE IF NOT EXISTS row (
  tbl TEXT NOT NULL,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  data TEXT NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (tbl, id)
);
CREATE INDEX IF NOT EXISTS row_seq ON row (seq);
CREATE TABLE IF NOT EXISTS epoch (n INTEGER NOT NULL);
INSERT INTO epoch (n) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM epoch);
-- A row while the account's going: syncs are refused (see closeIfEmpty).
CREATE TABLE IF NOT EXISTS closed (at INTEGER NOT NULL);
`;

/** The request if it's well formed, else null. Rows are otherwise stored as they come. */
export function parseSync(body: unknown): SyncRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { cursor, changes, epoch } = body as Record<string, unknown>;
  if (typeof cursor !== 'number' || !Number.isSafeInteger(cursor) || cursor < 0) return null;
  if (epoch != null && (typeof epoch !== 'number' || !Number.isSafeInteger(epoch))) return null;
  if (!Array.isArray(changes) || changes.length > PUSH_LIMIT) return null;
  return changes.every(isSyncRow) ? { cursor, changes, epoch: epoch ?? null } : null;
}

/** Keeps the newer of each row, then returns what the phone hasn't seen. Run it in a transaction. */
export function sync(sql: Sql, { cursor, changes, epoch }: SyncRequest): SyncResponse {
  const current = currentEpoch(sql);
  // The account was replaced since this phone last looked: its rows belong to what was there before.
  if (typeof epoch === 'number' && epoch !== current) return { cursor, changes: [], more: false, epoch: current };

  // The last number given: the counter's, or past it if a sync ever stopped part way outside a transaction
  // and left rows numbered past it. Either way no number is given twice.
  let seq = sql.all<{ seq: number }>(
    'SELECT MAX((SELECT seq FROM counter), COALESCE((SELECT MAX(seq) FROM row), 0)) AS seq',
  )[0].seq;
  let firstWritten = Infinity;
  for (const row of changes) {
    let data = JSON.stringify(row.data);
    // More than a phone could send back, so not one's own row: left out, and the rest go in.
    if (data.length > ROW_CHARS) continue;
    const [old] = sql.all<{ updated_at: number; data: string }>(
      'SELECT updated_at, data FROM row WHERE tbl = ? AND id = ?',
      row.tbl,
      row.id,
    );
    if (old && old.updated_at >= row.updated_at) continue;
    seq += 1;
    if (old) {
      // A phone on an older version doesn't send columns it doesn't know; they stay as a newer one left
      // them, unless that takes the row past its limit.
      const merged = JSON.stringify({ ...(JSON.parse(old.data) as Record<string, unknown>), ...row.data });
      if (merged.length <= ROW_CHARS) data = merged;
    }
    sql.run(
      `INSERT INTO row (tbl, id, updated_at, data, seq) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (tbl, id) DO UPDATE SET updated_at = excluded.updated_at, data = excluded.data, seq = excluded.seq`,
      row.tbl,
      row.id,
      row.updated_at,
      data,
      seq,
    );
    firstWritten = Math.min(firstWritten, seq);
  }
  // Written once, after the rows, as Cloudflare bills every row written.
  if (Number.isFinite(firstWritten)) sql.run('UPDATE counter SET seq = ?', seq);

  // What this phone just wrote comes last, so leaving it out is leaving out the end.
  const rows = sql.all<{ tbl: string; id: string; updated_at: number; data: string; seq: number }>(
    'SELECT tbl, id, updated_at, data, seq FROM row WHERE seq > ? AND seq < ? ORDER BY seq LIMIT ?',
    cursor,
    Number.isFinite(firstWritten) ? firstWritten : Number.MAX_SAFE_INTEGER,
    PULL_LIMIT + 1,
  );
  // A page ends at PULL_LIMIT rows or BATCH_CHARS of them, whichever comes first, and holds one at least.
  let chars = 0;
  let size = 0;
  while (size < Math.min(rows.length, PULL_LIMIT) && (size === 0 || chars + rows[size].data.length <= BATCH_CHARS)) {
    chars += rows[size++].data.length;
  }
  const more = rows.length > size;
  const page = rows.slice(0, size);
  const last = more ? page[page.length - 1].seq : seq;
  return {
    cursor: Math.max(cursor, last),
    more,
    changes: page.map<SyncRow>((r) => ({ tbl: r.tbl, id: r.id, updated_at: r.updated_at, data: JSON.parse(r.data) })),
    epoch: current,
  };
}

function currentEpoch(sql: Sql): number {
  return sql.all<{ n: number }>('SELECT n FROM epoch')[0].n;
}

export function summary(sql: Sql): DataSummary {
  const count = (tables: readonly string[]) =>
    sql.all<{ n: number }>(
      `SELECT COUNT(*) AS n FROM row
       WHERE tbl IN (${tables.map(() => '?').join(', ')}) AND json_extract(data, '$.deleted_at') IS NULL`,
      ...tables,
    )[0].n;
  return {
    workouts: count(summaryTables.workouts),
    templates: count(summaryTables.templates),
    weigh_ins: count(summaryTables.weigh_ins),
    drinks: count(summaryTables.drinks),
  };
}

/** Every row stored, live or deleted: what the account takes to keep. */
/** Live rows of each table, for the admin dashboard: counts only. */
export function tableCounts(sql: Sql): Record<string, number> {
  const rows = sql.all<{ tbl: string; n: number }>(
    `SELECT tbl, COUNT(*) AS n FROM row WHERE json_extract(data, '$.deleted_at') IS NULL GROUP BY tbl`,
  );
  return Object.fromEntries(rows.map((r) => [r.tbl, r.n]));
}

export function rowCount(sql: Sql): number {
  return sql.all<{ n: number }>('SELECT COUNT(*) AS n FROM row')[0].n;
}

/**
 * Whether the account holds something a person would miss, so another account mustn't take its sign-in:
 * what the summary counts, or a custom exercise, a folder or a schedule. Settings and edited library
 * exercises alone don't count.
 */
export function hasContent(sql: Sql): boolean {
  if (hasData(summary(sql))) return true;
  return (
    sql.all<{ n: number }>(
      `SELECT COUNT(*) AS n FROM row
       WHERE json_extract(data, '$.deleted_at') IS NULL
         AND (tbl IN ('template_folder', 'schedule') OR (tbl = 'exercise' AND json_extract(data, '$.is_custom') = 1))`,
    )[0].n > 0
  );
}

export const isClosed = (sql: Sql): boolean => sql.all('SELECT 1 FROM closed LIMIT 1').length > 0;

/** Closes the account unless it holds content (`hasContent`); whether it did. Run in one transaction. */
export function closeIfEmpty(sql: Sql, now: number): boolean {
  if (hasContent(sql)) return false;
  close(sql, now);
  return true;
}

export function close(sql: Sql, now: number): void {
  sql.run('DELETE FROM closed');
  sql.run('INSERT INTO closed (at) VALUES (?)', now);
}

export function reopen(sql: Sql): void {
  sql.run('DELETE FROM closed');
}

/**
 * Removes every row, for a phone whose data replaces the account's, and returns the new epoch.
 * Other phones see the epoch has moved and start over from what the account holds then.
 */
export function clear(sql: Sql): number {
  // Rows a sync left numbered past the counter (see sync) hand their numbers to it before they go.
  sql.run('UPDATE counter SET seq = (SELECT MAX(seq) FROM row) WHERE seq < (SELECT COALESCE(MAX(seq), 0) FROM row)');
  sql.run('DELETE FROM row');
  sql.run('UPDATE epoch SET n = n + 1');
  return currentEpoch(sql);
}
