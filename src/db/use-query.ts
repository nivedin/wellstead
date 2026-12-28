import { addDatabaseChangeListener, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';

import { getSettings } from './settings';
import { settled, writing } from './transaction';
import { getActiveWorkout } from './workouts';

type Options = {
  /**
   * The tables the query reads. A change to any other leaves it alone. Without this, every change
   * re-runs it but those to the sync bookkeeping (`account`, `sync_change`), which only the
   * queries that name them read.
   */
  tables?: readonly string[];
  /** While true the query waits: it re-runs once, when this turns false, if anything changed meanwhile. */
  paused?: boolean;
  /** Keeps the last result while new `deps` load, where a moment of nothing would show as a flicker. */
  keep?: boolean;
  /** False for a result that can't change while it's on screen: the query runs for its `deps` only. */
  live?: boolean;
};

/** Everything a finished or running workout is made of. */
export const workoutTables = ['workout', 'workout_exercise', 'workout_set', 'exercise'] as const;
export const templateTables = ['template', 'template_folder', 'template_exercise', 'template_set', 'exercise'] as const;
export const accountTables = ['account', 'sync_change'] as const;

const bookkeeping: readonly string[] = accountTables;

type Listener = (tables: ReadonlySet<string>) => void;
const listeners = new Set<Listener>();
let subscription: { remove: () => void } | undefined;
let changed = new Set<string>();
let timer: ReturnType<typeof setTimeout>;

/** Tells the queries once the burst is over. */
function tell() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    // A transaction still open has more to write. Read now, a query would see it half done, and
    // hold its next write up: a long restore then waits on every query between each of its writes.
    if (writing()) return void settled().then(tell);
    const tables = changed;
    changed = new Set();
    listeners.forEach((each) => each(tables));
  }, 30);
}

/** One listener for every query: a transaction fires an event per row, and each is heard once, not once per query. */
function onChange(listener: Listener): () => void {
  listeners.add(listener);
  subscription ??= addDatabaseChangeListener(({ tableName }) => {
    changed.add(tableName);
    tell();
  });
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    subscription?.remove();
    subscription = undefined;
    clearTimeout(timer);
  };
}

/** Results as text, to tell whether a re-run found anything new. Maps and sets don't survive JSON on their own. */
const print = (value: unknown) =>
  JSON.stringify(value, (_, v) => (v instanceof Map || v instanceof Set ? [...v] : v)) ?? 'undefined';

/**
 * Runs `query` and re-runs it when the database changes. Returns undefined until the first result
 * for the current `deps` arrives. A re-run that finds the same as before changes nothing, so
 * nothing re-renders.
 */
export function useQuery<T>(
  query: (db: SQLiteDatabase) => Promise<T>,
  deps: readonly unknown[],
  { tables, paused = false, keep = false, live = true }: Options = {},
): T | undefined {
  const db = useSQLiteContext();
  const key = JSON.stringify(deps);
  const [result, setResult] = useState<{ key: string; value: T }>();
  const seen = useRef<{ key?: string; text?: string }>({});
  // Set while the database has moved on from what's shown: by a change while paused, or a run cut short.
  const stale = useRef(false);
  const watched = tables?.join(',');

  useEffect(() => {
    let cancelled = false;
    const run = (again = 2) => {
      stale.current = true;
      query(db).then(
        (value) => {
          if (cancelled) return;
          stale.current = false;
          const text = print(value);
          if (seen.current.key === key && seen.current.text === text) return;
          seen.current = { key, text };
          setResult({ key, value });
        },
        (error) => {
          // After unmount the database may already be closed; that error is expected.
          if (cancelled) return;
          // SQLite cuts short a read under way as a sync switches the foreign key checks off, and on again after: it's
          // whole once that's done.
          if (again > 0 && String(error).includes('abort due to ROLLBACK')) settled().then(() => cancelled || run(again - 1));
          else console.error(error);
        },
      );
    };
    // New `deps` always run; a pause only holds back the re-runs.
    if (seen.current.key !== key || (stale.current && !paused)) run();

    const names = watched?.split(',');
    const mine = (table: string) => (names ? names.includes(table) : !bookkeeping.includes(table));
    const stop = live
      ? onChange((changes) => {
          if (![...changes].some(mine)) return;
          if (paused) stale.current = true;
          else run();
        })
      : undefined;
    return () => {
      cancelled = true;
      stop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key, paused, live, watched]);

  if (result?.key === key) return result.value;
  return keep ? result?.value : undefined;
}

export const useSettings = () => useQuery(getSettings, [], { tables: ['setting'] });

/** The workout in progress: undefined until known, null when there's none. */
export const useActiveWorkout = () => useQuery(getActiveWorkout, [], { tables: ['workout'] });
