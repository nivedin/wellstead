import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

type Offer = { run: () => void | Promise<void> };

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
 */
export function offerUndo(run: Offer['run']): void {
  set({ run });
  AccessibilityInfo.isScreenReaderEnabled().then((reading) => {
    if (!reading && offer?.run === run) timer = setTimeout(() => set(null), SHOWN_FOR);
  });
}

export function clearUndo(): void {
  if (offer) set(null);
}

/** What `UndoPill` shows: a function that takes the last thing back, or null with nothing to. */
export function useUndo(): (() => void) | null {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => offer,
  );
  if (!current) return null;
  return () => {
    set(null);
    current.run();
  };
}
