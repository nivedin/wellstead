import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { countHealthChanges } from '@/db/health-write';
import { useQuery, useSettings } from '@/db/use-query';
import { writeHealth } from '@/lib/health-write';

/**
 * Saves finished workouts and body weights to Health Connect (Apple Health on iOS) while the app is open and saving is
 * on: whatever is waiting when it opens or comes back, and each change as it's made.
 */
export function HealthSync() {
  const db = useSQLiteContext();
  const on = useSettings()?.health_write;
  // The tables its triggers watch too, in case a change one of them makes isn't told of on its own.
  const waiting = useQuery(countHealthChanges, [], { tables: ['health_change', 'workout', 'body_weight'] });

  useEffect(() => {
    if (on && waiting) writeHealth(db);
  }, [db, on, waiting]);

  // What a failed save left waiting gets another try.
  useEffect(() => {
    if (!on) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') writeHealth(db);
    });
    return () => subscription.remove();
  }, [db, on]);

  return null;
}
