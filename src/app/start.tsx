import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { getUpNext } from '@/db/recommend';
import { getTemplateDraft } from '@/db/templates';
import { getActiveWorkout, startPlannedWorkout, startWorkout } from '@/db/workouts';
import { widgetStartKey } from '@/lib/home-widgets';
import { startedPage } from '@/lib/use-begin';

/**
 * Where the Up Next widget lands: starts its workout, unless one is already running, and opens it.
 * Any app or web page can open a link here, so only one carrying the widget's key starts anything.
 * Every other, and a workout that can no longer be started, opens the app.
 */
export default function Start() {
  const db = useSQLiteContext();
  const { template, planned, key } = useLocalSearchParams<{ template?: string; planned?: string; key?: string }>();

  useEffect(() => {
    const start = async () => {
      if (!key || key !== widgetStartKey()) return '/';
      if (await getActiveWorkout(db)) return '/workout';
      if (planned) {
        const plan = (await getUpNext(db, Date.now()))?.plan;
        if (!plan) return '/';
        await startPlannedWorkout(db, plan);
      } else if (template) {
        // `startWorkout` starts an empty workout for a template that has gone.
        if (!(await getTemplateDraft(db, template))) return '/';
        await startWorkout(db, template);
      } else {
        await startWorkout(db);
      }
      return startedPage(db);
    };
    start().then(
      (page) => router.replace(page),
      () => router.replace('/'),
    );
  }, [db, template, planned, key]);

  return null;
}
