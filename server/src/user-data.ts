import { DurableObject } from 'cloudflare:workers';

import type { DataSummary, SyncRequest, SyncResponse } from '../../src/lib/sync-protocol';

import { clear, schema, summary, sync, type Sql } from './store';

/** Years of daily logging come to a few tens of megabytes; past this an account isn't someone's training. */
const MAX_BYTES = 200 * 1024 * 1024;

/** One person's synced rows, in a database of their own. */
export class UserData extends DurableObject<Env> {
  private sql: Sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const storage = ctx.storage.sql;
    this.sql = {
      all: <T>(query: string, ...params: (string | number | null)[]) =>
        storage.exec(query, ...params).toArray() as T[],
      run: (query, ...params) => {
        storage.exec(query, ...params);
      },
    };
    ctx.blockConcurrencyWhile(async () => {
      storage.exec(schema);
    });
  }

  /** Null when the account is full and the phone sent more. */
  sync(request: SyncRequest): SyncResponse | null {
    if (request.changes.length > 0 && this.ctx.storage.sql.databaseSize > MAX_BYTES) return null;
    return this.ctx.storage.transactionSync(() => sync(this.sql, request));
  }

  summary(): DataSummary {
    return summary(this.sql);
  }

  clear(): number {
    return this.ctx.storage.transactionSync(() => clear(this.sql));
  }

  /** Removes everything, for an account being deleted. */
  async destroy(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
