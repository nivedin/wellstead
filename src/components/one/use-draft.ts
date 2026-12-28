import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { SetValues, WorkoutSet } from '@/db/types';
import { changeSet } from '@/db/workouts';
import { dropDraft, holdDraft } from '@/lib/one/drafts';

/** `todo`: the set was still to do. */
type Held = { id: string; before: SetValues; patch: Partial<SetValues>; todo: boolean };

const fields = ['weight_kg', 'reps', 'seconds'] as const;

/** Changes to a set are saved, and carried down to the sets below, once they've stopped for this long. */
const IDLE = 900;

/**
 * A set's values as they're being changed: shown at once, and saved when the changing stops, when another set takes
 * its place, or the page or the app goes. `typed` changes wait for `save`, as a number half typed isn't one to carry down.
 * A touch can come before what the last one did is drawn: what it does goes on from `newest()`, never from `patch`.
 */
export function useDraft(set: Pick<WorkoutSet, 'id' | 'completed_at' | keyof SetValues> | null) {
  const db = useSQLiteContext();
  const [held, setHeld] = useState<Held | null>(null);
  const pending = useRef<Held | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = set?.id;

  // Once the database has them, its own are shown. With another set's turn, or no set's, they're let go.
  const own = held !== null && held.id === id ? held : null;
  if (held && (!own || fields.every((f) => own.patch[f] === undefined || own.patch[f] === set?.[f]))) setHeld(null);

  const save = useCallback(
    async (said: Partial<SetValues> = {}) => {
      clearTimeout(timer.current);
      const change = pending.current;
      pending.current = null;
      if (!change) return;
      dropDraft(change.id);
      const patch = { ...change.patch };
      for (const field of fields) if (field in said) delete patch[field];
      if (Object.keys(said).length > 0) setHeld((now) => (now?.id === change.id ? { ...now, patch } : now));
      await changeSet(db, change.id, patch, change.before, change.todo);
    },
    [db],
  );

  useEffect(() => () => void save(), [id, save]);

  // The Lock Screen's card says the set, and logs it, as it's saved.
  useEffect(() => {
    const away = AppState.addEventListener('change', (state) => {
      if (state !== 'active') save();
    });
    return () => away.remove();
  }, [save]);

  const newest = (): Partial<SetValues> => (pending.current?.id === id ? pending.current?.patch : own?.patch) ?? {};

  const edit = (patch: Partial<SetValues>, typed = false) => {
    if (!set) return;
    const { weight_kg, reps, seconds } = set;
    const so = newest();
    const before = pending.current?.id === set.id ? pending.current.before : { weight_kg, reps, seconds, ...so };
    const next = { id: set.id, before, patch: { ...so, ...patch }, todo: set.completed_at == null };
    pending.current = next;
    holdDraft(set.id, save);
    setHeld(next);
    clearTimeout(timer.current);
    if (!typed) timer.current = setTimeout(save, IDLE);
  };

  return { patch: own?.patch ?? {}, newest, edit, save };
}
