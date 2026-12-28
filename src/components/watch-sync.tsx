import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { accents } from '@/constants/accents';
import { templateTables, useActiveWorkout, useQuery, useSettings, workoutTables } from '@/db/use-query';
import { applyWatchHeart } from '@/db/heart';
import { applyWatchWorkout, getWatchPlan, getWatchWorkout } from '@/db/watch';
import { restIsOnWatch } from '@/lib/card-link';
import { startOfDay } from '@/lib/days';
import { useNow } from '@/lib/use-now';
import { useUpNext } from '@/lib/use-up-next';
import {
  forgetWatchHeart,
  forgetWatchWorkout,
  onWatchState,
  onWatchSync,
  onWatchWorkout,
  pendingWatchHearts,
  pendingWatchWorkouts,
  publishWatchPlan,
  publishWatchWorkout,
  watchReady,
} from '@/lib/watch-link';

/** Whether there's a watch to send to, kept up as one is paired, or the app put on it or taken off. */
function useWatchReady() {
  return useSyncExternalStore(subscribeToWatch, watchReady);
}

function subscribeToWatch(changed: () => void) {
  const watch = onWatchState(changed);
  return () => watch.remove();
}

/** Keeps the watch up to date, and takes in what it has done, while the app runs. */
export function WatchSync() {
  const db = useSQLiteContext();
  // Most iPhones have no watch: nothing is worked out for one until there is one.
  const ready = useWatchReady();
  // Each sync the watch asks for sends what it has again.
  const [syncs, resend] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    const takeInPending = async () => {
      for (const doc of await pendingWatchWorkouts()) {
        // The watch tells of its own rests.
        restIsOnWatch(doc.rest_ends_at);
        try {
          if (!(await applyWatchWorkout(db, doc))) continue;
        } catch (error) {
          // One that can't be taken in waits for the next try, and doesn't hold up those behind it.
          console.warn('Could not take in a workout from the watch', error);
          continue;
        }
        forgetWatchWorkout(doc.id);
      }
      // After the workouts, so heart rate that comes with its finished workout lands in the same pass.
      for (const heart of await pendingWatchHearts()) {
        try {
          if (!(await applyWatchHeart(db, heart))) continue;
        } catch (error) {
          console.warn('Could not take in heart rate from the watch', error);
          continue;
        }
        forgetWatchHeart(heart.workout_id);
      }
    };
    // One at a time, so a second pass can't start on a workout the first is still taking in.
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
    // A watch that has just come along may have workouts waiting.
    const watch = onWatchState((ready) => {
      if (ready) takeIn();
    });
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') takeIn();
    });
    return () => {
      change.remove();
      sync.remove();
      watch.remove();
      foreground.remove();
    };
  }, [db]);

  return ready ? <WatchPublish syncs={syncs} /> : null;
}

/** Sends the watch the plan, or the workout under way, and again on each of the watch's syncs. */
function WatchPublish({ syncs }: { syncs: number }) {
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const active = useActiveWorkout();
  const settings = useSettings();
  const next = useUpNext(now, today, !!active);
  const id = active?.id;
  const upNext = next && {
    template_id: next.template?.id ?? null,
    reason: next.reason ?? null,
    planned: next.plan ?? null,
  };

  // Takes a query per exercise, and the watch has no use for a new plan during a workout.
  const plan = useQuery(
    async (db) => {
      if (active !== null || !settings || next === undefined) return null;
      const { light, dark } = accents[settings.accent];
      const plan = await getWatchPlan(db, { fill: light, text: dark, up_next: upNext ?? null }, Date.now());
      return JSON.stringify(plan);
    },
    // The plan carries its day, so a new one sends it again.
    [active, settings, upNext, today],
    { tables: [...workoutTables, ...templateTables, 'schedule'] },
  );

  const workout = useQuery(
    async (db) => {
      if (active === undefined) return undefined;
      return JSON.stringify(id ? await getWatchWorkout(db, id) : null);
    },
    [id, active === undefined],
    { tables: workoutTables },
  );

  useEffect(() => {
    if (plan) publishWatchPlan(JSON.parse(plan));
  }, [plan, syncs]);

  useEffect(() => {
    if (workout) publishWatchWorkout(JSON.parse(workout));
  }, [workout, syncs]);

  return null;
}
