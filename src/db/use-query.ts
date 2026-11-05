import { addDatabaseChangeListener, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useState } from 'react';

/**
 * Runs `query` and re-runs it whenever the database changes.
 * Returns undefined until the first result for the current `deps` arrives.
 */
export function useQuery<T>(query: (db: SQLiteDatabase) => Promise<T>, deps: readonly unknown[]): T | undefined {
  const db = useSQLiteContext();
  const key = JSON.stringify(deps);
  const [result, setResult] = useState<{ key: string; value: T }>();

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const run = () => {
      if (cancelled) return;
      query(db).then(
        (value) => {
          if (!cancelled) setResult({ key, value });
        },
        (error) => {
          // After unmount the database may already be closed; that error is expected.
          if (!cancelled) console.error(error);
        },
      );
    };
    run();
    const subscription = addDatabaseChangeListener(() => {
      // A transaction fires one event per row; run once the burst is over.
      clearTimeout(timer);
      timer = setTimeout(run, 30);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      subscription.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key]);

  return result?.key === key ? result.value : undefined;
}
