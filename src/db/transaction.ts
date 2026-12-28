import type { Db } from './types';

const queues = new WeakMap<Db, Promise<unknown>>();

/**
 * Runs `task` once everything queued before it on this database has finished. A database has one
 * connection, so anything that must not interleave with a transaction waits its turn here.
 * Not re-entrant: a task that queues another and awaits it never finishes.
 */
export function exclusive<T>(db: Db, task: () => Promise<T>): Promise<T> {
  open++;
  const run = (queues.get(db) ?? Promise.resolve()).then(task, task);
  const done = () => {
    if (--open > 0) return;
    const all = waiting;
    waiting = [];
    all.forEach((resolve) => resolve());
  };
  queues.set(db, run.then(done, done));
  return run;
}

let open = 0;
let waiting: (() => void)[] = [];

/** Whether anything queued here is still to finish. */
export const writing = () => open > 0;

/** Resolves once nothing queued here is left to finish. */
export function settled(): Promise<void> {
  return open === 0 ? Promise.resolve() : new Promise((resolve) => waiting.push(resolve));
}

/**
 * A transaction that no other can start inside. expo-sqlite's own `withTransactionAsync` doesn't
 * wait: a second BEGIN fails, and its ROLLBACK undoes the first one's work.
 */
export function transaction(db: Db, task: () => Promise<void>): Promise<void> {
  return exclusive(db, () => db.withTransactionAsync(task));
}
