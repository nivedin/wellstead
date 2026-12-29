import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';

import { glide, isGliding, type Carry } from '@/components/glide/glide';
import { clientOf } from '@/db/owner';
import type { Db } from '@/db/types';
import { useDb } from '@/db/use-db';
import { hasOpenSet, startPlannedWorkout, startWorkout } from '@/db/workouts';

import { ofClient } from './of-client';
import { isStarting, setStarting } from './starting';
import type { useUpNext } from './use-up-next';

/**
 * The page of the workout that's just been started: it counts three seconds down to its first set, where there's one.
 * A client's doesn't, as whoever holds the phone isn't about to lift.
 */
export async function startedPage(db: Db): Promise<Href> {
  const counts = clientOf(db) === null && (await hasOpenSet(db));
  return { pathname: '/workout', params: { ...ofClient(db), ...(counts && { count: '1' }) } };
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
  const db = useDb();
  return async (startIt: (db: Db) => Promise<string | null>, carry?: Carry) => {
    if (isStarting() || isGliding()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await startAndOpen(db, startIt, carry);
  };
}

/** Starts the workout Up Next picked, or an empty one without a pick. */
export const startPick = (pick: ReturnType<typeof useUpNext>) => (db: Db) =>
  pick?.plan ? startPlannedWorkout(db, pick.plan) : startWorkout(db, pick?.template?.id ?? null);
