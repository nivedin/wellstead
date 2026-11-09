import { DurableObject } from 'cloudflare:workers';

import type { DataSummary, SyncRequest, SyncResponse } from '../../src/lib/sync-protocol';

import { clear, schema, summary, sync, type Sql } from './store';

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

  sync(request: SyncRequest): SyncResponse {
    return this.ctx.storage.transactionSync(() => sync(this.sql, request));
  }

  summary(): DataSummary {
    return summary(this.sql);
  }

  clear(): void {
    this.ctx.storage.transactionSync(() => clear(this.sql));
  }

  /** Removes everything, for an account being deleted. */
  async destroy(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
