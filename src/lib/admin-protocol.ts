import type { DataSummary, Provider } from './sync-protocol';

/**
 * What the owner's admin dashboard (`admin/`) gets from the sync server's `AdminApi` entrypoint, over a
 * service binding: who each account is and counts of what it holds, never the content of anyone's data.
 */

/** How much an account's Durable Object holds. */
export type AdminStats = { summary: DataSummary; rows: number; bytes: number };

export type AdminAccount = {
  id: string;
  name: string;
  email: string;
  /** How it signs in, in the order each was added: the first is how it joined. */
  providers: Provider[];
  createdAt: number;
  /** When one of its phones last used its session. */
  seenAt: number | null;
  sessions: number;
  /** A subscription paid up to now, as the app counts Plus. */
  plus: { store: 'apple' | 'google'; activeUntil: number; renews: boolean; sandbox: boolean } | null;
  aiThisMonth: number;
  aiReports: number;
  aiBlockedAt: number | null;
  /** Null when its Durable Object didn't answer. */
  stats: AdminStats | null;
};

/** The calls `AdminApi` answers. */
export type AdminCalls = {
  /** Every account, oldest first. */
  accounts(): Promise<AdminAccount[]>;
  /** Turns Claude off or back on for an account; whether the account exists. */
  setAiBlocked(accountId: string, blocked: boolean): Promise<boolean>;
};
