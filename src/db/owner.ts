import type { Db } from './types';

/** On a trainer's phone each client has a database of their own beside the phone's: whose each is, and the phone's. */
const clients = new WeakMap<Db, { id: string; owner: Db }>();

/** Says that `db` is this client's, on the phone whose own database is `owner`. */
export function belongsTo(db: Db, id: string, owner: Db): void {
  clients.set(db, { id, owner });
}

/** The client whose database this is, or null for the phone's own. */
export const clientOf = (db: Db): string | null => clients.get(db)?.id ?? null;

/** The phone's own database, given that or a client's. */
export const ownerOf = (db: Db): Db => clients.get(db)?.owner ?? db;
