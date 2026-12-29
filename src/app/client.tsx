import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { Face } from '@/components/clients/face';
import { NameSheet } from '@/components/name-sheet';
import { holdClient, makeClient } from '@/db/client-db';
import { addClient, getClient, renameClient } from '@/db/clients';
import { newId } from '@/db/id';
import { useOwnDb } from '@/db/use-db';
import { useQuery } from '@/db/use-query';

/** Adds a client and opens their page, or renames one with `?id=`. */
export default function ClientScreen() {
  const own = useOwnDb();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const current = useQuery((db) => (id ? getClient(db, id) : Promise.resolve(null)), [id]);

  // Their database is made while their name's typed, so their page is there at once.
  const [made] = useState(newId);
  useEffect(() => {
    if (id) return;
    const letGo = holdClient(made);
    makeClient(own, made).catch(console.error);
    return letGo;
  }, [own, id, made]);

  if (id && !current) return null;
  return (
    <NameSheet
      title={id ? 'Rename Client' : 'New Client'}
      name={current?.name}
      label="Name"
      autoCorrect={false}
      picture={(name) => <Face name={name} size={52} />}
      action={(name) => (id ? 'Rename' : `Add ${name || 'Client'}`)}
      onSave={async (name) => {
        if (id) {
          await renameClient(own, id, name);
          return router.back();
        }
        await addClient(own, name, made);
        router.dismissTo({ pathname: '/clients/[client]', params: { client: made } });
      }}
    />
  );
}
