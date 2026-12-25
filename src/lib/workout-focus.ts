import { useSyncExternalStore } from 'react';

import type { Focus } from './voice-set';

type Held = Focus & { workoutId: string };

let held: Held | null = null;
const listeners = new Set<() => void>();

const of = (workoutId: string): Focus | null => (held?.workoutId === workoutId ? held : null);

/**
 * The exercise last moved to in a workout, by voice or on One at a Time, or null: what voice logs into and what One
 * at a Time shows, so the two never mean different sets. See `voiceEntry` for how long it holds.
 */
export const workoutFocus = of;

/** Moves to an exercise. Returns what puts the one before back, for an undo. */
export function focusOn(workoutId: string, entryId: string): () => void {
  const before = held;
  set({ workoutId, entryId, at: Date.now() });
  return () => set(before);
}

function set(next: Held | null) {
  held = next;
  listeners.forEach((listener) => listener());
}

export function useWorkoutFocus(workoutId: string | undefined): Focus | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (workoutId === undefined ? null : of(workoutId)),
  );
}
