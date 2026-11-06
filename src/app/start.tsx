import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { getUpNext } from '@/db/recommend';
import { getActiveWorkout, startPlannedWorkout, startWorkout } from '@/db/workouts';

/** Where a widget lands: starts its workout, unless one is already running, and opens it. */
export default function Start() {
  const db = useSQLiteContext();
  const { template, planned } = useLocalSearchParams<{ template?: string; planned?: string }>();

  useEffect(() => {
    (async () => {
      if (!(await getActiveWorkout(db))) {
        const plan = planned ? (await getUpNext(db, Date.now()))?.plan : undefined;
        if (plan) await startPlannedWorkout(db, plan);
        else await startWorkout(db, template ?? null);
      }
      router.replace('/workout');
    })();
  }, [db, template, planned]);

  return null;
}
