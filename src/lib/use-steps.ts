import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { updateSetting } from '@/db/settings';
import { useSettings } from '@/db/use-query';
import { connectSteps, getStepsAccess, hasStepsSource, readStepsByDay, type StepsAccess } from '@/lib/steps';

type Days = { day: number; value: number }[];
type Read = { access: StepsAccess | null; days?: Days };

async function readAll(today: number, days: number, wanted: boolean): Promise<Read> {
  const system = await getStepsAccess();
  // Turned off here, steps count as disconnected whatever the system allows.
  if (system !== 'connected' || !wanted) return { access: system === 'connected' ? 'disconnected' : system };
  // Health Connect can refuse reads for a while (rate limits). Access is known all the same.
  return { access: system, days: await readStepsByDay(today, days).catch(() => undefined) };
}

// Where access stands, for every screen at once: undefined until it's known, null with no steps source.
let access: StepsAccess | null | undefined = hasStepsSource() ? undefined : null;
const watchers = new Set<() => void>();

function setAccess(next: StepsAccess | null) {
  if (next === access) return;
  access = next;
  watchers.forEach((watcher) => watcher());
}

// Asked as the app starts, so Today mostly knows by its first frame whether to offer Connect. Being
// connected waits for the setting, which can turn steps off here.
getStepsAccess().then(
  (system) => {
    if (access === undefined && system !== 'connected') setAccess(system);
  },
  () => {},
);

/** How long a finished read still answers for the same days. */
const JUST_READ = 1000;
/** Reads under way or just finished, so every screen asking for the same days shares one. */
const reads = new Map<string, { result: Promise<Read>; done: boolean }>();

/** `again` is for when something has changed since: only a read still under way will do. */
function read(today: number, days: number, wanted: boolean, again: boolean): Promise<Read> {
  const key = `${today}:${days}:${wanted}`;
  const shared = reads.get(key);
  if (shared && !(again && shared.done)) return shared.result;

  const entry = { result: readAll(today, days, wanted), done: false };
  reads.set(key, entry);
  const finish = () => {
    entry.done = true;
    setTimeout(() => {
      if (reads.get(key) === entry) reads.delete(key);
    }, JUST_READ);
  };
  entry.result.then(finish, finish);
  return entry.result;
}

/**
 * Steps on each of the last `days` days, ending with `today`. Read on open, whenever the app comes back to the
 * foreground (including from a permission screen), and on `refresh`. Nothing is stored.
 *
 * `access` is undefined until it's known, and stays so if it couldn't be checked; null where there's no steps
 * source. `days` is undefined until they're read.
 */
export function useSteps(today: number, days = 7) {
  const db = useSQLiteContext();
  const settings = useSettings();
  const wanted = settings?.health_connected;
  const known = useSyncExternalStore(
    (watcher) => {
      watchers.add(watcher);
      return () => watchers.delete(watcher);
    },
    () => access,
  );
  const [shown, setShown] = useState<{ key: string; days: Days }>();
  const [refreshing, setRefreshing] = useState(false);
  const key = `${today}:${days}`;

  const show = (result: Read) => {
    setAccess(result.access);
    if (result.days) setShown({ key, days: result.days });
  };
  const load = (want: boolean | undefined, again = false) => {
    if (want === undefined) return Promise.resolve();
    // A check that failed keeps what's shown.
    return read(today, days, want, again).then(show, () => {});
  };

  useEffect(() => {
    if (wanted === undefined) return;
    let current = true;
    const run = () =>
      read(today, days, wanted, false).then(
        (result) => {
          if (current) show(result);
        },
        () => {},
      );
    run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => {
      current = false;
      subscription.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, days, wanted]);

  return {
    access: known,
    days: shown?.key === key ? shown.days : undefined,
    refreshing,
    refresh: async () => {
      setRefreshing(true);
      await load(wanted, true);
      setRefreshing(false);
    },
    connect: async () => {
      if (known === null) return;
      await updateSetting(db, 'health_connected', true);
      try {
        // Disconnecting here leaves the system's permission alone, so there may be nothing to ask.
        const system = await getStepsAccess();
        if (system && system !== 'connected' && !(await connectSteps(system))) return;
      } catch {
        return;
      }
      await load(true, true);
    },
    disconnect: () => updateSetting(db, 'health_connected', false),
  };
}
