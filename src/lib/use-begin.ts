import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef } from 'react';

import type { Db } from '@/db/types';
import { hasOpenSet, startPlannedWorkout, startWorkout } from '@/db/workouts';

import type { useUpNext } from './use-up-next';

/** The page of the workout that's just been started: it counts three seconds down to its first set, where there's one. */
export async function startedPage(db: Db): Promise<Href> {
  return (await hasOpenSet(db)) ? { pathname: '/workout', params: { count: '1' } } : '/workout';
}

/** The button that starts a workout is there for this long after, till its page has covered it. */
const COVERED = 600;

/** Starts what `begin` is given and opens it. A second tap while it starts does nothing. */
export function useBegin() {
  const db = useSQLiteContext();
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
