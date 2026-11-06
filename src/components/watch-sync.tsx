import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useReducer } from 'react';
import { AppState } from 'react-native';

import { accents } from '@/constants/accents';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { applyWatchWorkout, getWatchPlan, getWatchWorkout } from '@/db/watch';
import { getActiveWorkout } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { cancelRestAlert } from '@/lib/rest-alert';
import { useNow } from '@/lib/use-now';
import { useUpNext } from '@/lib/use-up-next';
import {
  forgetWatchWorkout,
  onWatchSync,
  onWatchWorkout,
  pendingWatchWorkouts,
  publishWatchPlan,
  publishWatchWorkout,
} from '@/lib/watch-link';

/** Keeps the watch up to date, and takes in what it has done, while the app runs. */
export function WatchSync() {
  const db = useSQLiteContext();
  // Each sync the watch asks for sends what it has again.
  const [syncs, resend] = useReducer((count: number) => count + 1, 0);
  const now = useNow(true, 60_000);
  const next = useUpNext(now, startOfDay(now));
  const active = useQuery(getActiveWorkout, []);
  const settings = useQuery(getSettings, []);
  const id = active?.id;
  const upNext = next && { template_id: next.template?.id ?? null, reason: next.reason ?? null, planned: next.plan ?? null };

  // Takes a query per exercise, and the watch has no use for a new plan during a workout.
  const plan = useQuery(
    async (db) => {
      if (active !== null || !settings || next === undefined) return null;
      const { light, dark } = accents[settings.accent];
      const plan = await getWatchPlan(db, { fill: light, text: dark, up_next: upNext ?? null }, Date.now());
      return JSON.stringify(plan);
    },
    [active, settings, upNext],
  );

  const workout = useQuery(
    async (db) => {
      if (active === undefined) return undefined;
      return JSON.stringify(id ? await getWatchWorkout(db, id) : null);
    },
    [id, active === undefined],
  );

  useEffect(() => {
    if (plan) publishWatchPlan(JSON.parse(plan));
  }, [plan, syncs]);

  useEffect(() => {
    if (workout) publishWatchWorkout(JSON.parse(workout));
  }, [workout, syncs]);

  useEffect(() => {
    const takeInPending = async () => {
      for (const doc of await pendingWatchWorkouts()) {
        const over = await applyWatchWorkout(db, doc);
        if (!over) continue;
        forgetWatchWorkout(doc.id);
        cancelRestAlert();
      }
    };
    // One at a time: two overlapping transactions can undo each other.
    let queue: Promise<void> = Promise.resolve();
    const takeIn = () => {
      queue = queue.then(takeInPending, takeInPending);
    };
    takeIn();
    const change = onWatchWorkout(takeIn);
    const sync = onWatchSync(() => {
      takeIn();
      resend();
    });
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') takeIn();
    });
    return () => {
      change.remove();
      sync.remove();
      foreground.remove();
    };
  }, [db]);

  return null;
}
