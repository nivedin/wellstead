import { useFocusEffect } from 'expo-router';
import { useCallback, useReducer } from 'react';
import { AppState } from 'react-native';

import type { Settings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { CARD_GAP, hasHeartLine } from '@/lib/heart';
import { askHeartAccess, fromHealth, readWorkoutHeart } from '@/lib/workout-heart';

/**
 * A finished workout's heart rate within its times, when there's a line to draw: two readings in a
 * row close enough to join. Apple Health's arrive late from an Apple Watch and change nothing here,
 * so it's read again each time the screen or the app comes back. The first time, it asks to read.
 * With Apple Health disconnected in Settings it's neither asked nor read.
 */
export function useWorkoutHeart(
  workout: { id: string; started_at: number; ended_at: number | null } | undefined,
  settings: Settings | undefined,
) {
  const [reads, readAgain] = useReducer((n: number) => n + 1, 0);
  const finished = workout?.ended_at != null;
  // Until the settings are read, whether it may be isn't known.
  const allowed = settings !== undefined && (!fromHealth || settings.health_connected);
  useFocusEffect(
    useCallback(() => {
      if (!finished || !allowed) return;
      askHeartAccess().then((asked) => asked && readAgain());
      readAgain();
      const change = AppState.addEventListener('change', (state) => state === 'active' && readAgain());
      return () => change.remove();
    }, [finished, allowed]),
  );
  const samples = useQuery(
    async (db) => (allowed && workout?.ended_at != null ? readWorkoutHeart(db, workout) : null),
    [workout?.id, workout?.started_at, workout?.ended_at, allowed, reads],
    { tables: ['workout_heart'], keep: true },
  );
  return allowed && samples && hasHeartLine(samples, CARD_GAP) ? samples : null;
}
