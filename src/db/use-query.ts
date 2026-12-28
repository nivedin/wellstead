import type { SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';

import { onChange } from './changes';
import { ownerOf } from './owner';
import { getSettings } from './settings';
import { settled } from './transaction';
import { useDb, useOwnDb } from './use-db';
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
  /** On a client's page too, it's read from the phone's own. */
  own?: boolean;
};

/** Everything a finished or running workout is made of. */
export const workoutTables = ['workout', 'workout_exercise', 'workout_set', 'exercise'] as const;
export const templateTables = ['template', 'template_folder', 'template_exercise', 'template_set', 'exercise'] as const;
export const accountTables = ['account', 'sync_change'] as const;

const bookkeeping: readonly string[] = accountTables;

/** Results as text, to tell whether a re-run found anything new. Maps and sets don't survive JSON on their own. */
const print = (value: unknown) =>
  JSON.stringify(value, (_, v) => (v instanceof Map || v instanceof Set ? [...v] : v)) ?? 'undefined';

/**
 * Runs `query` and re-runs it when the database changes. Returns undefined until the first result
 * for the current `deps` arrives, and for another client's database never what this one's held.
 * A re-run that finds the same as before changes nothing, so nothing re-renders.
 */
export function useQuery<T>(
  query: (db: SQLiteDatabase) => Promise<T>,
  deps: readonly unknown[],
  { tables, paused = false, keep = false, live = true, own = false }: Options = {},
): T | undefined {
  const theirs = useDb();
  const phones = useOwnDb();
  const db = own ? phones : theirs;
  const key = JSON.stringify(deps);
  const [result, setResult] = useState<{ db: SQLiteDatabase; key: string; value: T }>();
  const seen = useRef<{ db?: SQLiteDatabase; key?: string; text?: string }>({});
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
          if (seen.current.db === db && seen.current.key === key && seen.current.text === text) return;
          seen.current = { db, key, text };
          setResult({ db, key, value });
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
    if (seen.current.db !== db || seen.current.key !== key || (stale.current && !paused)) run();

    const names = watched?.split(',');
    const heard = (mine: (table: string) => boolean) => (changes: ReadonlySet<string>) => {
      if (![...changes].some(mine)) return;
      if (paused) stale.current = true;
      else run();
    };
    const stops = live ? [onChange(db, heard((table) => (names ? names.includes(table) : !bookkeeping.includes(table))))] : [];
    // A client's page goes by the phone's settings too, which are with the trainer's own.
    const owner = ownerOf(db) as SQLiteDatabase;
    if (live && owner !== db && names?.includes('setting')) stops.push(onChange(owner, heard((table) => table === 'setting')));
    return () => {
      cancelled = true;
      stops.forEach((stop) => stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key, paused, live, watched]);

  return result?.db === db && (keep || result.key === key) ? result.value : undefined;
}

export const useSettings = () => useQuery(getSettings, [], { tables: ['setting'] });

/** The workout in progress: undefined until known, null when there's none. `own` is the phone's, on a client's page too. */
export const useActiveWorkout = ({ own }: Pick<Options, 'own'> = {}) => useQuery(getActiveWorkout, [], { tables: ['workout'], own });
