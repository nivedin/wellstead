/**
 * What the phone and the server (`server/`) exchange. The server stores rows whole and never reads
 * their columns, so a new table or column syncs without a server change.
 */

/** One row of a synced table. `id` is its key: a setting's is its name. */
export type SyncRow = {
  tbl: string;
  id: string;
  updated_at: number;
  data: Record<string, unknown>;
};

/**
 * The phone's changes since it last synced, and where it is in the server's history. The server
 * keeps the newer of each row, by `updated_at`, and answers with what the phone hasn't seen.
 */
export type SyncRequest = {
  cursor: number;
  changes: SyncRow[];
  /** The `epoch` this phone last saw. The server takes nothing in from a phone on an older one. */
  epoch?: number | null;
};

/**
 * Changes from other phones, oldest first. `more` while there are more than one answer holds.
 * `epoch` counts the times the account's data was replaced whole: a phone that sees it change
 * holds rows the account no longer has, and starts over from what the account has now.
 */
export type SyncResponse = { cursor: number; changes: SyncRow[]; more: boolean; epoch?: number };

export const PUSH_LIMIT = 500;
export const PULL_LIMIT = 1000;

/**
 * The most one row's data may be as JSON, in characters: hundreds of times what the app writes.
 * Neither side keeps a longer one from the other, as a row one can't take back stops a phone syncing.
 */
export const ROW_CHARS = 100_000;

/**
 * The most the rows of one push, or of one page of a pull, may come to, counted the same way. A
 * character is three bytes at most, so with the rest of a request it stays within `SYNC_BYTES`.
 */
export const BATCH_CHARS = 1_000_000;

/** The most the server reads of a sync request. */
export const SYNC_BYTES = 4 * 1024 * 1024;

/** Whether the server takes `r` as a row. The phone asks too, so it sends nothing that would be refused. */
export function isSyncRow(r: unknown): r is SyncRow {
  if (typeof r !== 'object' || r === null) return false;
  const { tbl, id, updated_at, data } = r as Record<string, unknown>;
  return (
    typeof tbl === 'string' &&
    /^[a-z_]{1,40}$/.test(tbl) &&
    typeof id === 'string' &&
    id.length > 0 &&
    id.length <= 100 &&
    typeof updated_at === 'number' &&
    Number.isFinite(updated_at) &&
    typeof data === 'object' &&
    data !== null &&
    !Array.isArray(data)
  );
}

export type Profile = { email: string; name: string; given_name: string; photo: string | null };

/** Counts of the things a person would miss, to tell two sets of data apart. */
export type DataSummary = { workouts: number; templates: number; weigh_ins: number; drinks: number };

export type SignInResponse = { token: string; profile: Profile; data: DataSummary };

/** Tables whose live rows count towards a `DataSummary`. */
export const summaryTables = {
  workouts: ['workout'],
  templates: ['template'],
  weigh_ins: ['body_weight'],
  drinks: ['water'],
} as const satisfies Record<keyof DataSummary, string[]>;

export const hasData = (d: DataSummary) => Object.values(d).some((n) => n > 0);
