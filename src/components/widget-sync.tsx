import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { lastProtein, logProtein, proteinOn } from '@/db/protein';
import { getSettings, updateSetting } from '@/db/settings';
import { streakTables } from '@/db/streak';
import type { Db } from '@/db/types';
import { templateTables, useActiveWorkout, useQuery, useSettings, workoutTables } from '@/db/use-query';
import { lastWater, logWater, waterByDay } from '@/db/water';
import { getWidgetDays } from '@/db/widget-days';
import { addDays, startOfDay, startOfWeek } from '@/lib/days';
import { isWeekWidgetPlaced, updateHomeWidgets, widgetTaps, type WidgetTap } from '@/lib/home-widgets';
import { PROTEIN_ENTRY } from '@/lib/protein';
import type { Plate, Shown } from '@/lib/shown';
import { askBackgroundSteps } from '@/lib/steps';
import { fromDisplayWater, glassMl, toDisplayWater, waterUnit } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';
import { useTaps } from '@/lib/use-taps';
import { always, drawnDay, picturesOf, widgetLooks, type WidgetData } from '@/lib/widget-data';

import { usePictures } from './widgets/pictures';

const dayTables = [...new Set([...workoutTables, ...templateTables, ...streakTables, 'setting'])];

async function writeDown(db: Db, { id, kind, amount, at }: WidgetTap) {
  if (kind === 'protein') await logProtein(db, amount, at, false, id);
  else await logWater(db, fromDisplayWater(amount, (await getSettings(db)).unit), at, id);
}

/** Keeps the widgets up to date, and writes down what's logged on them, while the app runs. */
export function WidgetSync() {
  const db = useSQLiteContext();
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const settings = useSettings();
  const active = useActiveWorkout();
  const written = useTaps(widgetTaps, writeDown);
  // A workout under way is told of by its card, and nothing of these days can change before it's finished.
  const days = useQuery((db) => getWidgetDays(db, Date.now()), [today], { tables: dayTables, paused: active !== null });
  const logged = useQuery(
    async (db) => ({
      grams: await proteinOn(db, today),
      usual: await lastProtein(db),
      ml: (await waterByDay(db, today, 1))[0].ml,
      glass: await lastWater(db),
    }),
    [today, written],
    { tables: ['protein', 'water'] },
  );
  const steps = useSteps(today);
  const connected = steps.access === 'connected';
  // Never over a workout in progress.
  const askForBackground = connected && settings?.background_steps_asked === false && active === null;

  const wanted = days ? [...new Map(days.flatMap(picturesOf).concat(always).map((shown) => [JSON.stringify(shown), shown])).values()] : [];
  const drawnOf = usePictures(wanted, settings?.accent);

  const data = ((): string | null => {
    if (!settings || !days || !logged) return null;
    const { accent, unit, protein_goal, water_goal_ml, step_goal } = settings;
    const picture = (shown: Shown) => drawnOf(shown, accent);
    const plates = (lit: boolean) =>
      Object.fromEntries((['done', 'open', 'rest'] as const).map((plate) => [plate, picture({ of: 'day', plate, today: lit }).name])) as Record<Plate, string>;
    const monday = startOfWeek(today);
    return JSON.stringify({
      days: days.map((day) => drawnDay(day, picture)),
      protein: { goal: protein_goal, grams: logged.grams, usual: logged.usual ?? PROTEIN_ENTRY.usual },
      water: {
        goal: toDisplayWater(water_goal_ml, unit),
        amount: toDisplayWater(logged.ml, unit),
        glass: toDisplayWater(logged.glass ?? glassMl(unit), unit),
        unit: waterUnit(unit),
      },
      // Left out until they're read, so that nothing flickers.
      ...(steps.access !== undefined &&
        (!connected || steps.days) && {
          steps: connected
            ? {
                start: monday,
                days: Array.from({ length: 7 }, (_, i) => steps.days!.find((s) => s.day === addDays(monday, i))?.value ?? 0),
                on: today,
                goal: step_goal,
              }
            : null,
        }),
      looks: widgetLooks(accent),
      figure: { plain: picture({ of: 'stand', lit: false }).name, lit: picture({ of: 'stand', lit: true }).name },
      plates: { ...plates(false), today: plates(true) },
    } satisfies WidgetData);
  })();

  useEffect(() => {
    if (data !== null && written !== null) updateHomeWidgets(JSON.parse(data), written);
  }, [data, written]);

  // Someone who connected before this widget existed hasn't been asked. `now` rechecks for one just placed.
  useEffect(() => {
    if (!askForBackground || !isWeekWidgetPlaced()) return;
    updateSetting(db, 'background_steps_asked', true);
    askBackgroundSteps();
  }, [db, askForBackground, now]);

  return null;
}
