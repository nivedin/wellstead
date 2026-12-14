import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

type Offer = { run: () => void | Promise<void>; label?: string };

/** Long enough to notice and reach for, short enough not to sit over the page. */
const SHOWN_FOR = 5000;

let offer: Offer | null = null;
let timer: ReturnType<typeof setTimeout>;
const listeners = new Set<() => void>();

function set(next: Offer | null) {
  clearTimeout(timer);
  offer = next;
  listeners.forEach((listener) => listener());
}

/**
 * Offers to take back what was just done: `run` puts it back. One at a time, the newest. It goes
 * after a few seconds, except with a screen reader on, where finding it takes longer than that.
 * `label` says what was done, where that isn't plain from the page: a set heard by voice.
 */
export function offerUndo(run: Offer['run'], label?: string): void {
  set({ run, label });
  AccessibilityInfo.isScreenReaderEnabled().then((reading) => {
    if (!reading && offer?.run === run) timer = setTimeout(() => set(null), SHOWN_FOR);
  });
}

/** What the Undo on offer would run, or null with none: to tell whether it's still one's own. */
export const undoOffered = (): Offer['run'] | null => offer?.run ?? null;

/** Takes back what was just done, as a tap on Undo does; false with nothing to take back. */
export function takeUndo(): boolean {
  const current = offer;
  if (!current) return false;
  set(null);
  current.run();
  return true;
}

export function clearUndo(): void {
  if (offer) set(null);
}

/** What `UndoPill` shows: what was done and a function that takes it back, or null with nothing to. */
export function useUndo(): { label?: string; undo: () => void } | null {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => offer,
  );
  if (!current) return null;
  return {
    label: current.label,
    undo: () => {
      set(null);
      current.run();
    },
  };
}
