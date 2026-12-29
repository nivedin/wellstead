import * as Notifications from 'expo-notifications';
import { useEffect, useReducer } from 'react';
import { AppState } from 'react-native';

import { applyCardTap } from '@/db/card';
import { getSettings, updateSetting } from '@/db/settings';
import type { Db } from '@/db/types';
import { useDb } from '@/db/use-db';
import { useActiveWorkout, useQuery, useSettings, workoutTables } from '@/db/use-query';
import { getPreviousSets, getWorkoutDetail } from '@/db/workouts';
import { cardTaps, onCardTap, showCard, watchRestEnd } from '@/lib/card-link';
import { timerAlertsAllowed } from '@/lib/exact-alarms';
import { liftShown, workoutShown } from '@/lib/shown';
import { startStopwatch, stopStopwatch, useRunning } from '@/lib/stopwatch';
import { useTaps } from '@/lib/use-taps';
import { cardPlan, type CardTap } from '@/lib/workout-card';
import { useWorkoutFocus } from '@/lib/workout-focus';

import { usePictures } from './widgets/pictures';

async function writeDown(db: Db, tap: CardTap) {
  const counts = await applyCardTap(db, tap);
  if (tap.kind === 'hold' && counts) startStopwatch(db, tap.set, tap.to ? (tap.to - tap.at) / 1000 : null, tap.at);
  if (tap.kind === 'stop') stopStopwatch(tap.set);
}

/** Keeps the workout under way on the Lock Screen, and writes down what's tapped there, while the app runs. */
export function CardSync() {
  const db = useDb();
  const active = useActiveWorkout();
  const settings = useSettings();
  const running = useRunning();
  const id = active?.id;
  const focus = useWorkoutFocus(id);
  const written = useTaps(cardTaps, writeDown, onCardTap);
  // Shown again as the app comes to the front: iOS lets a card be put up only there.
  const [fronts, showAgain] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const front = AppState.addEventListener('change', (state) => state === 'active' && showAgain());
    return () => front.remove();
  }, []);

  // Read again once taps are written down, though they may have changed nothing: the card waits to be told.
  const workout = useQuery((db) => (id ? getWorkoutDetail(db, id) : Promise.resolve(null)), [id, written], {
    tables: workoutTables,
  });
  const exercises = [...new Set(workout?.exercises.map((e) => e.exercise_id))];
  const previous = useQuery(
    async (db) =>
      new Map(await Promise.all(exercises.map(async (each) => [each, await getPreviousSets(db, each, id!)] as const))),
    [id, exercises],
    { live: false },
  );

  const whole = workoutShown((workout?.exercises ?? []).map(({ exercise, sets }) => ({ ...exercise, sets: sets.length })));
  const drawnOf = usePictures(workout ? [...workout.exercises.map((e) => liftShown(e.exercise)), whole] : [], settings?.accent);

  const plan =
    active === undefined || workout === undefined || !settings || (workout && !previous)
      ? undefined
      : workout &&
        JSON.stringify(
          cardPlan({
            workout,
            previous: previous!,
            focus,
            running,
            unit: settings.unit,
            defaultRest: settings.default_rest_seconds,
            accent: settings.accent,
            quietRest: watchRestEnd(),
            restAlerts: settings.rest_alerts,
            picture: (exercise) => drawnOf(exercise ? liftShown(exercise) : whole, settings.accent),
          }),
        );

  useEffect(() => {
    if (plan !== undefined && written !== null) showCard(plan, written);
  }, [plan, written, fronts]);

  // The phone tells of a rest's end, and asks to the first time there's one.
  const resting = workout?.rest_ends_at != null && settings?.rest_alerts;
  useEffect(() => {
    if (!resting || AppState.currentState !== 'active') return;
    const ask = async () => {
      const { alarms_due: due } = await getSettings(db);
      if (due) await updateSetting(db, 'alarms_due', false);
      else if ((await Notifications.getPermissionsAsync()).granted) return;
      if (await timerAlertsAllowed(due)) showAgain();
    };
    // They may be unavailable: the rest in the app goes on without.
    ask().catch(() => {});
  }, [resting, db]);

  return null;
}
