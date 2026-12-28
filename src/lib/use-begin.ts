import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import { useRef } from 'react';

import { clientOf } from '@/db/owner';
import type { Db } from '@/db/types';
import { useDb } from '@/db/use-db';
import { hasOpenSet, startPlannedWorkout, startWorkout } from '@/db/workouts';

import { ofClient } from './of-client';
import type { useUpNext } from './use-up-next';

/**
 * The page of the workout that's just been started: it counts three seconds down to its first set, where there's one.
 * A client's doesn't, as whoever holds the phone isn't about to lift.
 */
export async function startedPage(db: Db): Promise<Href> {
  const counts = clientOf(db) === null && (await hasOpenSet(db));
  return { pathname: '/workout', params: { ...ofClient(db), ...(counts && { count: '1' }) } };
}

/** The button that starts a workout is there for this long after, till its page has covered it. */
const COVERED = 600;

/** Starts what `begin` is given and opens it. A second tap while it starts does nothing. */
export function useBegin() {
  const db = useDb();
  const starting = useRef(false);
  return async (startIt: (db: Db) => Promise<unknown>) => {
    if (starting.current) return;
    starting.current = true;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await startIt(db);
      router.push(await startedPage(db));
    } finally {
      setTimeout(() => (starting.current = false), COVERED);
    }
  };
}

/** Starts the workout Up Next picked, or an empty one without a pick. */
export const startPick = (pick: ReturnType<typeof useUpNext>) => (db: Db) =>
  pick?.plan ? startPlannedWorkout(db, pick.plan) : startWorkout(db, pick?.template?.id ?? null);
