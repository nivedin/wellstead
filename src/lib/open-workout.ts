import { router } from 'expo-router';
import { useEffect } from 'react';

import type { Db } from '@/db/types';

import { ofClient } from './of-client';

/** How many pages of the running workout are open, whatever's over them. */
let open = 0;

/** Says that this page is the running workout's, when it `is`. There's one in all: a client's takes the place of another's. */
export function useWorkoutPage(is: boolean): void {
  useEffect(() => {
    if (!is) return;
    open++;
    return () => {
      open--;
    };
  }, [is]);
}

const page = (db: Db) => ({ pathname: '/workout', params: ofClient(db) }) as const;

/** Opens the running workout: from a page over it, by going back to it, as a push would open it a second time. */
export const openWorkout = (db: Db): void => (open > 0 ? router.dismissTo(page(db)) : router.push(page(db)));

/** The same from a page that's gone once it has. */
export const openWorkoutInstead = (db: Db): void => (open > 0 ? router.dismissTo(page(db)) : router.replace(page(db)));
