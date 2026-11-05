import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { connectSteps, getStepsAccess, readStepsByDay, type StepsAccess } from '@/lib/steps';

async function readAll(today: number) {
  const access = await getStepsAccess();
  return { access, days: access === 'connected' ? await readStepsByDay(today) : undefined };
}

/**
 * The last 7 days of steps, ending with `today`. Read on open, whenever the app comes back to the
 * foreground (including from a permission screen), and on `refresh`. Nothing is stored.
 */
export function useSteps(today: number) {
  // Undefined while checking; null where there's no steps source.
  const [access, setAccess] = useState<StepsAccess | null>();
  const [days, setDays] = useState<{ day: number; value: number }[]>();
  const [refused, setRefused] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = () =>
    readAll(today).then(
      (result) => {
        setAccess(result.access);
        if (result.days) setDays(result.days);
      },
      // Health Connect can refuse reads for a while (rate limits); keep what's shown.
      () => {},
    );

  useEffect(() => {
    load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);

  return {
    access,
    days,
    refreshing,
    refresh: async () => {
      setRefreshing(true);
      await load();
      setRefreshing(false);
    },
    connect: async () => {
      if (!access || access === 'connected') return;
      if (await connectSteps(access, refused)) load();
      else if (access === 'disconnected') setRefused(true);
    },
  };
}
