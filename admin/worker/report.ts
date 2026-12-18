import type { AdminAccount } from '../../src/lib/admin-protocol';

/** What `GET /api/overview` answers: every account, and Cloudflare's numbers for them. */
export type Overview = {
  now: number;
  accounts: AdminAccount[];
  /** Null while the Cloudflare secrets aren't set, or when its analytics didn't answer. */
  usage: Usage | null;
};

export type Usage = {
  plan: Plan;
  /** The API Worker since midnight UTC. */
  today: { requests: number; errors: number };
  /** Rows every Durable Object wrote, a day at a time for the last 30 days (UTC), today last. */
  days: { date: string; rowsWritten: number }[];
  /** The same an hour at a time for the last 24 hours, this hour last. */
  hours: { at: number; rowsWritten: number }[];
  /** Rows each account's Durable Object wrote, by account id: a number for each of `days`, and the last 24 hours. */
  accounts: Record<string, { days: number[]; past24h: number }>;
};

/** How much of what the Workers Paid plan includes each month is used since it last renewed. */
export type Plan = {
  /** The day it last renewed (UTC), and the day it renews next. */
  since: string;
  renews: string;
  workers: { requests: number; cpuMs: number };
  durableObjects: { requests: number; gbSeconds: number; rowsRead: number; rowsWritten: number; storedBytes: number };
  d1: { rowsRead: number; rowsWritten: number; storedBytes: number };
};
