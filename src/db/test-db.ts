/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { migrate } from './migrations';
import type { Db } from './types';

/** An in-memory, migrated database with the expo-sqlite methods the app uses. Tests only. */
export async function openTestDb(): Promise<Db> {
  const raw = new DatabaseSync(':memory:');
  const plain = <T>(row: T) => (row ? { ...row } : null);
  const db = {
    execAsync: async (sql: string) => raw.exec(sql),
    runAsync: async (sql: string, ...params: SQLInputValue[]) => {
      const r = raw.prepare(sql).run(...params);
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    getAllAsync: async (sql: string, ...params: SQLInputValue[]) =>
      raw
        .prepare(sql)
        .all(...params)
        .map(plain),
    getFirstAsync: async (sql: string, ...params: SQLInputValue[]) => plain(raw.prepare(sql).get(...params)),
    withTransactionAsync: async (task: () => Promise<void>) => {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as Db;
  await migrate(db);
  return db;
}
