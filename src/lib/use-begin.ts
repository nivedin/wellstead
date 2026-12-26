import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef } from 'react';

import type { Db } from '@/db/types';
import { startPlannedWorkout, startWorkout } from '@/db/workouts';

import type { useUpNext } from './use-up-next';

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
      router.push('/workout');
    } finally {
      starting.current = false;
    }
  };
}

/** Starts the workout Up Next picked, or an empty one without a pick. */
export const startPick = (pick: ReturnType<typeof useUpNext>) => (db: Db) =>
  pick?.plan ? startPlannedWorkout(db, pick.plan) : startWorkout(db, pick?.template?.id ?? null);
