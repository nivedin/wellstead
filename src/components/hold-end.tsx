import { useEffect } from 'react';

import { clientOf } from '@/db/owner';
import { useDb } from '@/db/use-db';
import { useQuery, workoutTables } from '@/db/use-query';
import { isToHold } from '@/db/workouts';
import { stopStopwatch, useRunning } from '@/lib/stopwatch';

/**
 * Stops the count of a timed set that isn't there to do any more, whichever screen is showing: it's been logged
 * elsewhere, or it's gone with its exercise or its workout.
 */
export function HoldEnd() {
  const db = useDb();
  const running = useRunning();
  // Another's is for them to say.
  const setId = running?.client === clientOf(db) ? running.setId : undefined;
  const there = useQuery((db) => (setId ? isToHold(db, setId) : Promise.resolve(true)), [setId], { tables: workoutTables });

  useEffect(() => {
    if (setId && there === false) stopStopwatch(setId);
  }, [setId, there]);

  return null;
}
