import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { createContext, use, useEffect, useEffectEvent, useState, type ReactNode } from 'react';

import { holdClient, openClient, openedClient } from './client-db';

const Theirs = createContext<SQLiteDatabase | null>(null);

/** The phone's own database, wherever this is. */
export const useOwnDb = useSQLiteContext;

/** The database of whoever this is about: on a client's page the client's, everywhere else the phone's own. */
export function useDb(): SQLiteDatabase {
  const own = useOwnDb();
  return use(Theirs) ?? own;
}

type Props = {
  id: string;
  /** There's no such client, or their database won't open. */
  onFail?: (error: unknown) => void;
  children: ReactNode;
};

/** What's inside is about this client: it reads and writes their database. It's there at once unless that has still to open. */
export function ClientData({ id, onFail, children }: Props) {
  const own = useOwnDb();
  const [open, setOpen] = useState(() => ({ id, db: openedClient(own, id) }));
  if (open.id !== id) setOpen({ id, db: openedClient(own, id) });
  const fail = useEffectEvent((error: unknown) => onFail?.(error));
  useEffect(() => {
    let gone = false;
    const letGo = holdClient(id);
    openClient(own, id).then(
      (db) => gone || setOpen((was) => (was.id === id && was.db === db ? was : { id, db })),
      (error) => gone || fail(error),
    );
    return () => {
      gone = true;
      letGo();
    };
  }, [own, id]);
  return open.db ? <Theirs value={open.db}>{children}</Theirs> : null;
}

/** What's inside is about the trainer, though it's on a client's page. */
export const OwnData = ({ children }: { children: ReactNode }) => <Theirs value={null}>{children}</Theirs>;
