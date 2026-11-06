import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { getActiveWorkout, startWorkout } from '@/db/workouts';

/** Where a widget lands: starts its template, unless a workout is already running, and opens it. */
export default function Start() {
  const db = useSQLiteContext();
  const { template } = useLocalSearchParams<{ template?: string }>();

  useEffect(() => {
    (async () => {
      if (!(await getActiveWorkout(db))) await startWorkout(db, template ?? null);
      router.replace('/workout');
    })();
  }, [db, template]);

  return null;
}
