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

/** A service a person signs in with. An account has one of each at most. */
export type Provider = 'google' | 'apple';

/** One way into an account: which service, and the email it gave, if any. */
export type Identity = { provider: Provider; email: string };

/** What Google's sheet proves. */
export type GoogleProof = { idToken: string };

/**
 * What Apple's sheet proves. `nonce` is the raw value whose SHA-256, in lowercase hex, went to Apple.
 * Apple gives the name the first time only, so the phone keeps it until the server has it.
 */
export type AppleProof = {
  identityToken: string;
  authorizationCode: string | null;
  nonce: string;
  givenName?: string | null;
  familyName?: string | null;
};

/** Deleting an account from an iPhone proves Apple again, so Apple's grant can be withdrawn. */
export type DeleteAccountRequest = { apple?: AppleProof };

/**
 * Removing a way in proves one again, with the sheet: the one going, or one the account had before it.
 * Exactly one of the two.
 */
export type UnlinkRequest = { google: GoogleProof; apple?: undefined } | { apple: AppleProof; google?: undefined };

/** Why the server refused, where the app does something particular. */
export type ErrorCode =
  | 'in_use'
  | 'has_provider'
  | 'last'
  | 'not_allowed'
  | 'no_allowance'
  | 'month_limit'
  | 'blocked'
  | 'not_program'
  | 'unreadable'
  | 'unknown_purchase';
export type ErrorBody = { error: string; code?: ErrorCode };

/** The account as Settings shows it. */
export type AccountResponse = { profile: Profile; identities: Identity[] };

/** Counts of the things a person would miss, to tell two sets of data apart. */
export type DataSummary = { workouts: number; templates: number; weigh_ins: number; drinks: number };

export type SignInResponse = { token: string; profile: Profile; data: DataSummary; identities: Identity[] };

/** The most the server reads of a sign-in, link or delete request. */
export const SIGN_IN_BYTES = 16 * 1024;

/** Whether `body` is an AppleProof the server takes. The phone sends nothing else. */
export function isAppleProof(body: unknown): body is AppleProof {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false;
  const { identityToken, authorizationCode, nonce, givenName, familyName } = body as Record<string, unknown>;
  const text = (v: unknown, min: number, max: number) => typeof v === 'string' && v.length >= min && v.length <= max;
  const optional = (v: unknown, max: number) => v == null || text(v, 0, max);
  return (
    text(identityToken, 1, 8192) &&
    (authorizationCode === null || text(authorizationCode, 1, 1024)) &&
    text(nonce, 16, 128) &&
    optional(givenName, 100) &&
    optional(familyName, 100)
  );
}

/** Tables whose live rows count towards a `DataSummary`. */
export const summaryTables = {
  workouts: ['workout'],
  templates: ['template'],
  weigh_ins: ['body_weight'],
  drinks: ['water'],
} as const satisfies Record<keyof DataSummary, string[]>;

export const hasData = (d: DataSummary) => Object.values(d).some((n) => n > 0);
