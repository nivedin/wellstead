import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { glide, isGliding, type Carry } from '@/components/glide/glide';
import type { Db } from '@/db/types';
import { hasOpenSet, startPlannedWorkout, startWorkout } from '@/db/workouts';

import { isStarting, setStarting } from './starting';
import type { useUpNext } from './use-up-next';

/** The page of the workout that's just been started: it counts three seconds down to its first set, where there's one. */
export async function startedPage(db: Db): Promise<Href> {
  return (await hasOpenSet(db)) ? { pathname: '/workout', params: { count: '1' } } : '/workout';
}

/**
 * Starts a workout with `startIt`, which gives nothing where there was none to start, and opens it, with what's on this
 * page and goes on to that one. Another start is left out till it's begun, which its page says itself
 * (`useWorkoutPage`).
 */
export async function startAndOpen(db: Db, startIt: (db: Db) => Promise<string | null>, carry?: Carry) {
  if (isStarting() || isGliding()) return;
  setStarting(true);
  // Started while the page is still leaving.
  const started = startIt(db).then((id) => (id ? startedPage(db) : null));
  started.catch(() => setStarting(false));
  glide({
    carry,
    change: async () => {
      const page = await started;
      if (page) router.push(page);
      else setStarting(false);
      return page !== null;
    },
  });
}

/** Starts what `begin` is given and opens it, as a button does. */
export function useBegin() {
  const db = useSQLiteContext();
  return async (startIt: (db: Db) => Promise<string | null>, carry?: Carry) => {
    if (isStarting() || isGliding()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await startAndOpen(db, startIt, carry);
  };
}

/** Starts the workout Up Next picked, or an empty one without a pick. */
export const startPick = (pick: ReturnType<typeof useUpNext>) => (db: Db) =>
  pick?.plan ? startPlannedWorkout(db, pick.plan) : startWorkout(db, pick?.template?.id ?? null);
