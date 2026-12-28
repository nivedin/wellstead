import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';

/**
 * Why voice isn't listening in a running workout: paused with the microphone button, by itself after a while with
 * nothing done, or because a call or Siri took the microphone and it couldn't start again.
 */
export type VoicePause = 'manual' | 'auto' | 'broken';

type State = {
  /** The workout `pause` is for: a new workout starts listening. */
  workoutId: string | null;
  pause: VoicePause | null;
  /** The workout "Finish workout" was said in, till its page takes it (`useFinishAsked`). */
  finishAsked: string | null;
  /** What was last heard, shown in test builds. */
  heard: string | null;
  /** Whether someone is speaking now, for the microphone's bars. */
  speaking: boolean;
  /** When a command was last done, for the microphone's check. */
  doneAt: number;
};

let state: State = { workoutId: null, pause: null, finishAsked: null, heard: null, speaking: false, doneAt: 0 };
const listeners = new Set<() => void>();

function update(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useVoiceState(): State {
  return useSyncExternalStore(subscribe, () => state);
}

/** Why voice is paused in this workout, or null while it listens. */
export const pauseOf = (current: State, workoutId: string | null | undefined) =>
  workoutId != null && current.workoutId === workoutId ? current.pause : null;

export function setVoicePause(workoutId: string, pause: VoicePause | null): void {
  update({ workoutId, pause });
}

/** For the workout's page to ask about, whether it's open or on its way. */
export function askToFinish(workoutId: string): void {
  update({ finishAsked: workoutId });
}

/**
 * Calls `ask` each time "Finish workout" is said in this workout, and for what was said before its page opened, once
 * the page `canAsk`.
 */
export function useFinishAsked(workoutId: string | null, canAsk: boolean, ask: () => void): void {
  const { finishAsked } = useVoiceState();
  const asked = canAsk && workoutId !== null && finishAsked === workoutId;
  const now = useEffectEvent(ask);
  useEffect(() => {
    if (!asked) return;
    update({ finishAsked: null });
    now();
  }, [asked]);
}

export function showHeard(text: string | null): void {
  update({ heard: text });
}

export function setSpeaking(speaking: boolean): void {
  if (state.speaking !== speaking) update({ speaking });
}

export function showDone(): void {
  update({ doneAt: Date.now() });
}
