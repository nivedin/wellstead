import { use, useEffect } from 'react';

import { HoldEnd } from '@/components/hold-end';
import { RestEnd } from '@/components/rest-bar';
import { openClient, sweepClients } from '@/db/client-db';
import { listClients } from '@/db/clients';
import { ClientData, useDb, useOwnDb } from '@/db/use-db';
import { useQuery } from '@/db/use-query';
import { onRestAlert, ringRestEnds } from '@/lib/client-rest';
import { openWorkout } from '@/lib/open-workout';
import { Trainer } from '@/lib/trainer';

/** What goes on for every client who's training, whichever page is open: their rests end, and with the app behind they ring. */
export function ClientsTraining() {
  const own = useOwnDb();
  const trainer = use(Trainer);
  const clients = useQuery(listClients, [], { tables: ['client'] });
  const count = clients?.length;

  // Nothing's kept of a client who's gone.
  useEffect(() => {
    if (count !== undefined) sweepClients(own).catch(console.error);
  }, [own, count]);

  // What one did last is read once, for those added before the list of them said it.
  const unread = clients?.find((client) => client.workout === null)?.id;
  useEffect(() => {
    if (unread) openClient(own, unread).catch(console.error);
  }, [own, unread]);

  useEffect(() => {
    if (clients) ringRestEnds(trainer ? clients : []);
  }, [clients, trainer]);

  if (!trainer) return null;
  return clients
    ?.filter((client) => client.training_since !== null)
    .map((client) => (
      <ClientData key={client.id} id={client.id}>
        <RestEnd />
        <HoldEnd />
        <RestAlert id={client.id} />
      </ClientData>
    ));
}

/** A tap on it opens their workout. */
function RestAlert({ id }: { id: string }) {
  const db = useDb();
  useEffect(() => onRestAlert(id, () => openWorkout(db)), [id, db]);
  return null;
}
