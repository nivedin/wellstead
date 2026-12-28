import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { ClientData } from '@/db/use-db';
import { clientOn } from '@/lib/of-client';

/** The client's gone, or was never one: their page goes too. */
const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/**
 * Round every page of a stack: one with a `client` in its params is about them, and for another client it's made afresh.
 * The workout's page goes from one to another itself, and what it has over them both stays.
 */
export function aboutClient({ route, children }: { route: { name: string; params?: object }; children: ReactNode }) {
  const client = clientOn(route);
  if (client === null) return <>{children}</>;
  return (
    <ClientData key={route.name === 'workout' ? 'workout' : client} id={client} onFail={leave}>
      {children}
    </ClientData>
  );
}
