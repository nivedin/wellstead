import { useNetworkState } from 'expo-network';
import { addDatabaseChangeListener, useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { countUnsent, getAccount } from '@/db/sync';
import { accountTables, useQuery } from '@/db/use-query';
import { endLeftSessions, requestSync, useSyncState } from '@/lib/account';

/**
 * Keeps a signed-in phone in step with its account while the app runs: on opening, a little after
 * each change, when the connection comes back, soon after a failure, and every minute for changes
 * from other phones. Signed in or not, it ends the sessions the phone left without the server hearing.
 */
export function AccountSync() {
  const db = useSQLiteContext();
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  const online = useNetworkState().isInternetReachable;
  const { failed } = useSyncState();

  useEffect(() => {
    if (!signedIn) return;
    const sync = () => {
      if (AppState.currentState === 'active') requestSync(db);
    };
    sync();
    const appState = AppState.addEventListener('change', sync);
    const interval = setInterval(sync, 60_000);
    let timer: ReturnType<typeof setTimeout>;
    const changes = addDatabaseChangeListener(() => {
      clearTimeout(timer);
      // A sync's own writes leave nothing to send, so they don't start another.
      timer = setTimeout(async () => {
        if ((await countUnsent(db)) > 0) sync();
      }, 2000);
    });
    return () => {
      appState.remove();
      clearInterval(interval);
      clearTimeout(timer);
      changes.remove();
    };
  }, [db, signedIn]);

  useEffect(() => {
    if (signedIn && online) requestSync(db);
  }, [db, signedIn, online]);

  // Signed out while the server couldn't be reached: it hears now, whoever is signed in since.
  useEffect(() => {
    if (online !== false) endLeftSessions();
  }, [online]);

  // A server that couldn't be reached gets another try soon, not just at the minute.
  useEffect(() => {
    if (!signedIn || !failed) return;
    const retry = setTimeout(() => requestSync(db), 15_000);
    return () => clearTimeout(retry);
  }, [db, signedIn, failed]);

  return null;
}
