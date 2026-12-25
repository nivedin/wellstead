import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { SetValues } from '@/db/types';
import { carryDown, updateSet } from '@/db/workouts';

type Held = { id: string; before: SetValues; patch: Partial<SetValues> };

const fields = ['weight_kg', 'reps', 'seconds'] as const;

/** Changes to a set are saved, and carried down to the sets below, once they've stopped for this long. */
const IDLE = 900;

/**
 * A set's values as they're being changed: shown at once, and saved when the changing stops, when another set takes
 * its place or the page goes. `typed` changes wait for `save`, as a number half typed isn't one to carry down.
 */
export function useDraft(set: (SetValues & { id: string }) | null) {
  const db = useSQLiteContext();
  const [held, setHeld] = useState<Held | null>(null);
  const pending = useRef<Held | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = set?.id;

  // Once the database has them, its own are shown.
  const own = held !== null && held.id === id ? held : null;
  if (held && set && (!own || fields.every((f) => own.patch[f] === undefined || own.patch[f] === set[f]))) setHeld(null);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    const change = pending.current;
    pending.current = null;
    if (!change) return;
    await updateSet(db, change.id, change.patch);
    await carryDown(db, change.id, change.before);
  }, [db]);

  useEffect(() => () => void save(), [id, save]);

  const edit = (patch: Partial<SetValues>, typed = false) => {
    if (!set) return;
    const { weight_kg, reps, seconds } = set;
    const before = pending.current?.id === set.id ? pending.current.before : { weight_kg, reps, seconds, ...own?.patch };
    const next = { id: set.id, before, patch: { ...own?.patch, ...patch } };
    pending.current = next;
    setHeld(next);
    clearTimeout(timer.current);
    if (!typed) timer.current = setTimeout(save, IDLE);
  };

  return { patch: own?.patch ?? {}, edit, save };
}
