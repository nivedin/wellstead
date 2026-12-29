import { clientOf } from '@/db/owner';
import type { Db } from '@/db/types';

/**
 * The params of a page about whoever this database is of. With a `client` in them it reads and writes that client's
 * (`aboutClient`), and without one the trainer's own. So whatever can be about a client is opened with these.
 */
export const ofClient = (db: Db): { client?: string } => {
  const client = clientOf(db);
  return client ? { client } : {};
};

/** The trainer's own, whatever their params say: the router gives the tabs those of the page it opens inside them. */
const own = ['(tabs)', 'index'];

/** The client a page is about, or null when it's the trainer's own. */
export function clientOn({ name, params }: { name: string; params?: object }): string | null {
  if (own.includes(name)) return null;
  return (params as { client?: string } | undefined)?.client || null;
}
