/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import type { Db, Statement } from './accounts';

/**
 * An in-memory D1 over node:sqlite, for tests. As D1: foreign keys on, and a batch runs pre-bound
 * statements in one transaction, all or nothing, with no way to run code between them.
 */
export type TestDb = Db & {
  raw: DatabaseSync;
  /** Runs once, just before the next batch starts: another request getting in between two awaits. */
  beforeNextBatch?: () => void;
};

export const migrationsDir = join(import.meta.dirname, '..', 'migrations');

export function openTestD1(): TestDb {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');

  const statement = (query: string, values: SQLInputValue[] = []): Statement => {
    const prepared = () => raw.prepare(query);
    return {
      bind: (...more) => statement(query, [...values, ...(more as SQLInputValue[])]),
      first: async <T>() => {
        const row = prepared().get(...values);
        return row ? ({ ...row } as T) : null;
      },
      all: async <T>() => ({ results: prepared().all(...values).map((r) => ({ ...r }) as T) }),
      run: async () => ({ meta: { changes: Number(prepared().run(...values).changes) } }),
      // Read back by batch() below.
      ...({ query, values } as object),
    } as Statement;
  };

  const db: TestDb = {
    raw,
    prepare: (query) => statement(query),
    batch: async (statements) => {
      const hook = db.beforeNextBatch;
      db.beforeNextBatch = undefined;
      hook?.();
      raw.exec('BEGIN');
      try {
        const results = statements.map((s) => {
          const { query, values } = s as unknown as { query: string; values: SQLInputValue[] };
          return { meta: { changes: Number(raw.prepare(query).run(...values).changes) } };
        });
        raw.exec('COMMIT');
        return results;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return db;
}

/** Applies `server/migrations` up to and including the one numbered `upTo`, each in a transaction, as D1 does. */
export function applyMigrations(db: TestDb, upTo = Infinity, from = 0): void {
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    const n = Number(file.slice(0, 4));
    if (n <= from || n > upTo) continue;
    db.raw.exec('BEGIN');
    try {
      db.raw.exec(readFileSync(join(migrationsDir, file), 'utf8'));
      db.raw.exec('COMMIT');
    } catch (e) {
      db.raw.exec('ROLLBACK');
      throw e;
    }
  }
}

/** A migrated, empty accounts database. */
export function migratedD1(): TestDb {
  const db = openTestD1();
  applyMigrations(db);
  return db;
}
