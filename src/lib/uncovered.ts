import { useIsFocused } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';

/** How long a page or a sheet may take to come or go. What's opened over a page meanwhile, iOS never shows. */
const SETTLES = 700;

let sheets = 0;
const listeners = new Set<() => void>();
const count = (by: 1 | -1) => {
  sheets += by;
  listeners.forEach((listener) => listener());
};

/** Says that there's a sheet up while it `is`. */
export function useSheetUp(is: boolean): void {
  useEffect(() => {
    if (!is) return;
    count(1);
    return () => count(-1);
  }, [is]);
}

/** Whether a question asked of this page now would be seen: nothing is over it, or on its way there or back. */
export function useUncovered(): boolean {
  const focused = useIsFocused();
  const sheet = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => sheets > 0,
  );
  const free = focused && !sheet;
  const [settled, setSettled] = useState(false);
  if (!free && settled) setSettled(false);
  useEffect(() => {
    if (!free) return;
    const timer = setTimeout(() => setSettled(true), SETTLES);
    return () => clearTimeout(timer);
  }, [free]);
  return free && settled;
}
