import { useSyncExternalStore } from 'react';

import type { Focus } from './voice-set';

/** By workout, as a trainer's clients train at once and each is at a place of their own. */
const held = new Map<string, Focus>();
const listeners = new Set<() => void>();

const of = (workoutId: string): Focus | null => held.get(workoutId) ?? null;

/**
 * The exercise last moved to in a workout, by voice or on One at a Time, or null: what voice logs into and what One
 * at a Time shows, so the two never mean different sets. See `voiceEntry` for how long it holds.
 */
export const workoutFocus = of;

/** Moves to an exercise. Returns what puts the one before back, for an undo. */
export function focusOn(workoutId: string, entryId: string): () => void {
  const before = of(workoutId);
  set(workoutId, { entryId, at: Date.now() });
  return () => set(workoutId, before);
}

function set(workoutId: string, next: Focus | null) {
  if (next) held.set(workoutId, next);
  else held.delete(workoutId);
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
