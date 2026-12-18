import { WorkerEntrypoint } from 'cloudflare:workers';

import type { AdminAccount, AdminAccountDetail, AdminCalls, AdminStats } from '../../src/lib/admin-protocol';

import { adminAccountDetail, adminAccounts, setAiBlocked } from './admin';

/**
 * The way in for the owner's admin dashboard, the `dailygoals-admin` Worker, which calls it over a service
 * binding. A named entrypoint has no URL, so nothing on the internet reaches it; the dashboard sits behind
 * Cloudflare Access.
 */
export class AdminApi extends WorkerEntrypoint<Env> implements AdminCalls {
  /** Every account, oldest first, each with counts from its Durable Object (null if that couldn't answer). */
  async accounts(): Promise<AdminAccount[]> {
    const accounts = await adminAccounts(this.env.DB, Date.now());
    return Promise.all(accounts.map(async (account) => ({ ...account, stats: await this.stats(account.id) })));
  }

  /** Asks its Durable Object only once the account is known, so a made-up id doesn't create one. */
  async account(accountId: string): Promise<AdminAccountDetail | null> {
    const detail = await adminAccountDetail(this.env.DB, accountId, Date.now());
    if (!detail) return null;
    let tables: Record<string, number> | null = null;
    try {
      tables = await this.env.USER_DATA.getByName(accountId).adminTables();
    } catch (e) {
      console.error('Admin: no table counts for an account', e);
    }
    return { ...detail, tables };
  }

  async setAiBlocked(accountId: string, blocked: boolean): Promise<boolean> {
    return setAiBlocked(this.env.DB, accountId, blocked, Date.now());
  }

  private async stats(accountId: string): Promise<AdminStats | null> {
    try {
      return await this.env.USER_DATA.getByName(accountId).adminStats();
    } catch (e) {
      console.error('Admin: no counts for an account', e);
      return null;
    }
  }
}
