import { useSyncExternalStore } from 'react';
import { makeMutable } from 'react-native-reanimated';

/** What was tapped on the page onboarding ends on, which is Today's own first screen; or the file whose workouts they've asked for. */
export type Wanted = 'start' | 'choose' | { imports: string };

type Way = {
  /** Onboarding is done, and still over Today. */
  arriving: boolean;
  /** Tapped there before Today was up to it. */
  wanted: Wanted | null;
};

let way: Way = { arriving: false, wanted: null };
const listeners = new Set<() => void>();
const tell = (now: Way) => {
  way = now;
  listeners.forEach((listener) => listener());
};
/** Whether Today has what's on it, under that; and that they've tapped something there, and wait. */
export const landed = makeMutable(false);
export const hurried = makeMutable(false);

/** The way home: from the last page, till nothing's over Today any more. */
export function arrive() {
  landed.set(false);
  hurried.set(false);
  tell({ arriving: true, wanted: null });
}
export function wants(wanted: Wanted) {
  if (typeof wanted === 'string') hurried.set(true);
  tell({ ...way, wanted });
}
export const arrived = () => tell({ ...way, arriving: false });
/** It's not to be done twice. */
export const done = () => tell({ arriving: false, wanted: null });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useArriving = () => useSyncExternalStore(subscribe, () => way.arriving);
/** What Today is to do, now that it can be seen doing it. */
export const useWanted = () => useSyncExternalStore(subscribe, () => (way.arriving ? null : way.wanted));
