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

export type AiKind = 'program' | 'review' | 'paste' | 'photo' | 'workout';

/** More about one account, for its page: how it runs, still never what it logged. */
export type AdminAccountDetail = {
  /** Live rows of each kind it syncs, by table. Null when its Durable Object didn't answer. */
  tables: Record<string, number> | null;
  /** Its signed-in phones, the most recently used first. */
  sessions: { createdAt: number; usedAt: number }[];
  /** How it signs in, in the order each was added, with the email each gave. */
  identities: { provider: Provider; email: string; createdAt: number }[];
  /** Every subscription it has had, the latest first. */
  subscriptions: { store: 'apple' | 'google'; productId: string; sandbox: boolean; activeUntil: number; renews: boolean; checkedAt: number }[];
  /** What RevenueCat knows it by, once it has one of its purchases; else null. */
  revenueCatId: string | null;
  ai: { kind: AiKind; thisMonth: number; allTime: number }[];
  lastAiAt: number | null;
  /** The answers it reported, the latest first: the privacy policy says we read these. */
  reports: { kind: AiKind; reason: 'offensive' | 'unsafe' | 'other'; answer: string; createdAt: number }[];
};

/** The calls `AdminApi` answers. */
export type AdminCalls = {
  /** Every account, oldest first. */
  accounts(): Promise<AdminAccount[]>;
  /** One account's details; null if there's no such account. */
  account(accountId: string): Promise<AdminAccountDetail | null>;
  /** Turns Claude off or back on for an account; whether the account exists. */
  setAiBlocked(accountId: string, blocked: boolean): Promise<boolean>;
};
