import { addDatabaseChangeListener, type SQLiteDatabase } from 'expo-sqlite';

import { settled, writing } from './transaction';

type Listener = (tables: ReadonlySet<string>) => void;
/** By the database's file: a trainer's phone has one for each client too, and a change to one is nothing to the others. */
const listeners = new Map<string, Set<Listener>>();
let subscription: { remove: () => void } | undefined;
let changed = new Map<string, Set<string>>();
let timer: ReturnType<typeof setTimeout>;

/** A database is known by its file's name: on an iPhone SQLite says /private/var where the app says /var. */
const fileOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** Tells the listeners once the burst is over. */
function tell() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    // A transaction still open has more to write. Read now, a query would see it half done, and
    // hold its next write up: a long restore then waits on every query between each of its writes.
    if (writing()) return void settled().then(tell);
    const all = changed;
    changed = new Map();
    for (const [file, tables] of all) listeners.get(file)?.forEach((each) => each(tables));
  }, 30);
}

/**
 * Hears which tables of `db` changed, a burst at a time. One subscription serves every listener: a transaction fires an
 * event per row, and each is heard once, not once per query.
 */
export function onChange({ databasePath }: SQLiteDatabase, listener: Listener): () => void {
  const file = fileOf(databasePath);
  const its = listeners.get(file) ?? new Set();
  listeners.set(file, its.add(listener));
  subscription ??= addDatabaseChangeListener(({ databaseFilePath, tableName }) => {
    const from = fileOf(databaseFilePath);
    changed.set(from, (changed.get(from) ?? new Set()).add(tableName));
    tell();
  });
  return () => {
    its.delete(listener);
    if (its.size === 0) listeners.delete(file);
    if (listeners.size > 0) return;
    subscription?.remove();
    subscription = undefined;
    clearTimeout(timer);
  };
}
