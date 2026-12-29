import { useState, useSyncExternalStore } from 'react';

import { useActiveWorkout } from '@/db/use-query';

// Whether a workout is starting: from the tap till it's begun, on its own page.
let starting = false;
/** The longest that's waited for, should its page never say so: it can count down first. */
const LONGEST = 10_000;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const isStarting = () => starting;

export function setStarting(is: boolean) {
  clearTimeout(timer);
  if (is) timer = setTimeout(() => setStarting(false), LONGEST);
  if (starting === is) return;
  starting = is;
  listeners.forEach((listener) => listener());
}

/**
 * The workout in progress as a page it's started from shows it: once it's begun on its own. Until then what was tapped
 * stands still: it doesn't turn into Resume on its way out, and it's there to come back to.
 */
export function useShownWorkout() {
  const active = useActiveWorkout();
  const held = useSyncExternalStore(subscribe, isStarting);
  const [shown, setShown] = useState(active);
  if (!held && shown !== active) setShown(active);
  return held ? shown : active;
}
