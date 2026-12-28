import { useEffect } from 'react';

import { getAccount } from '@/db/sync';
import { accountTables, useQuery } from '@/db/use-query';
import { watchPurchases } from '@/lib/plus';

/**
 * Hands the server the store's purchases made away from the paywall while signed in. Signed out, they wait unfinished,
 * and come once someone signs in.
 */
export function PlusPurchases() {
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  useEffect(() => (signedIn ? watchPurchases() : undefined), [signedIn]);
  return null;
}
