import type { AdminAccount } from '../../src/lib/admin-protocol';
import { monthStart } from '../../src/lib/plus-protocol';
import type { Provider } from '../../src/lib/sync-protocol';

import type { Db } from './accounts';

/** An account as the owner's admin dashboard sees it, but for the counts its Durable Object adds (admin-api.ts). */
export type AdminProfile = Omit<AdminAccount, 'stats'>;

type AccountRow = {
  id: string;
  name: string;
  email: string;
  created_at: number;
  ai_blocked_at: number | null;
  seen_at: number | null;
  sessions: number;
  ai_month: number;
  ai_reports: number;
};

type SubscriptionRow = {
  account_id: string;
  store: 'apple' | 'google';
  active_until: number;
  renews: number;
  environment: string;
};

/** Every account, oldest first. */
export async function adminAccounts(db: Db, now: number): Promise<AdminProfile[]> {
  const accounts = db
    .prepare(
      `SELECT a.id, a.name, a.email, a.created_at, a.ai_blocked_at,
         (SELECT MAX(used_at) FROM session WHERE account_id = a.id) AS seen_at,
         (SELECT COUNT(*) FROM session WHERE account_id = a.id) AS sessions,
         (SELECT COUNT(*) FROM ai_request WHERE account_id = a.id AND created_at >= ?1) AS ai_month,
         (SELECT COUNT(*) FROM ai_report WHERE account_id = a.id) AS ai_reports
       FROM account a
       ORDER BY a.created_at, a.id`,
    )
    .bind(monthStart(now))
    .all<AccountRow>();
  const identities = db
    .prepare('SELECT account_id, provider FROM identity ORDER BY created_at, provider')
    .all<{ account_id: string; provider: Provider }>();
  // Plus as the app has it: a subscription paid up to now. The latest wins where an account has two.
  const subscriptions = db
    .prepare(
      `SELECT account_id, store, active_until, renews, environment FROM subscription
       WHERE active_until > ? ORDER BY active_until`,
    )
    .bind(now)
    .all<SubscriptionRow>();
  const [{ results }, linked, paid] = await Promise.all([accounts, identities, subscriptions]);
  const providers = new Map<string, Provider[]>();
  for (const { account_id, provider } of linked.results) {
    const list = providers.get(account_id) ?? [];
    if (!list.includes(provider)) list.push(provider);
    providers.set(account_id, list);
  }
  const plus = new Map(
    paid.results.map((s) => [
      s.account_id,
      { store: s.store, activeUntil: s.active_until, renews: s.renews === 1, sandbox: s.environment === 'Sandbox' },
    ]),
  );
  return results.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    providers: providers.get(row.id) ?? [],
    createdAt: row.created_at,
    seenAt: row.seen_at,
    sessions: row.sessions,
    plus: plus.get(row.id) ?? null,
    aiThisMonth: row.ai_month,
    aiReports: row.ai_reports,
    aiBlockedAt: row.ai_blocked_at,
  }));
}

/** Turns Claude off for an account, keeping when it was first turned off, or back on; whether the account exists. */
export async function setAiBlocked(db: Db, accountId: string, blocked: boolean, now: number): Promise<boolean> {
  const statement = blocked
    ? db.prepare('UPDATE account SET ai_blocked_at = COALESCE(ai_blocked_at, ?2) WHERE id = ?1').bind(accountId, now)
    : db.prepare('UPDATE account SET ai_blocked_at = NULL WHERE id = ?1').bind(accountId);
  const { meta } = await statement.run();
  return meta.changes > 0;
}
