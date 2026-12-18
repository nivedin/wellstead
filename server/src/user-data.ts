import { DurableObject } from 'cloudflare:workers';

import type { AdminStats } from '../../src/lib/admin-protocol';
import type { DataSummary, SyncRequest, SyncResponse } from '../../src/lib/sync-protocol';

import { clear, close, closeIfEmpty, isClosed, reopen, rowCount, schema, summary, sync, tableCounts, type Sql } from './store';

/** Years of daily logging come to a few tens of megabytes; past this an account isn't someone's training. */
const MAX_BYTES = 200 * 1024 * 1024;

/** One person's synced rows, in a database of their own. */
export class UserData extends DurableObject<Env> {
  private sql: Sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const storage = ctx.storage.sql;
    this.sql = {
      all: <T>(query: string, ...params: (string | number | null)[]) => storage.exec(query, ...params).toArray() as T[],
      run: (query, ...params) => {
        storage.exec(query, ...params);
      },
    };
    ctx.blockConcurrencyWhile(async () => {
      storage.exec(schema);
    });
  }

  /** 'full' when the account is full and the phone sent more; 'closed' while it's going. */
  sync(request: SyncRequest): SyncResponse | 'full' | 'closed' {
    if (request.changes.length > 0 && this.ctx.storage.sql.databaseSize > MAX_BYTES) return 'full';
    return this.ctx.storage.transactionSync(() => (isClosed(this.sql) ? 'closed' : sync(this.sql, request)));
  }

  summary(): DataSummary {
    return summary(this.sql);
  }

  /** Counts for the owner's admin dashboard (admin-api.ts), never the rows. */
  adminStats(): AdminStats {
    return { summary: summary(this.sql), rows: rowCount(this.sql), bytes: this.ctx.storage.sql.databaseSize };
  }

  adminTables(): Record<string, number> {
    return tableCounts(this.sql);
  }

  /** Closes the account for another to take its sign-in, unless it holds content (see store.ts). */
  closeIfEmpty(): boolean {
    return this.ctx.storage.transactionSync(() => closeIfEmpty(this.sql, Date.now()));
  }

  reopen(): void {
    reopen(this.sql);
  }

  /** The new epoch; null while the account's going. */
  clear(): number | null {
    return this.ctx.storage.transactionSync(() => (isClosed(this.sql) ? null : clear(this.sql)));
  }

  /**
   * Removes everything, for an account being deleted. What's left is empty and closed, so a sync that
   * was already on its way can't fill it again.
   */
  async destroy(): Promise<void> {
    await this.ctx.storage.deleteAll();
    this.ctx.storage.sql.exec(schema);
    close(this.sql, Date.now());
  }
}
