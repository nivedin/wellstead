import { useEffect, useState, useSyncExternalStore } from 'react';

/** How many of the pages that draw in 3D keep what they're drawn with: the one in front, and the one behind it. */
const KEPT = 2;

/** Those pages, the one that was last in front at the end. */
let pages: symbol[] = [];
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Whether a page is one of the last few that were in front. An exercise opens a workout that opens another exercise, on
 * and on, and each keeps its page: only these keep their picture's memory too.
 */
export function useNear(focused: boolean): boolean {
  const [page] = useState(() => Symbol());
  useEffect(() => {
    if (!focused || pages.at(-1) === page) return;
    pages = [...pages.filter((other) => other !== page), page];
    tell();
  }, [focused, page]);
  useEffect(
    () => () => {
      pages = pages.filter((other) => other !== page);
      tell();
    },
    [page],
  );
  return useSyncExternalStore(subscribe, () => pages.slice(-KEPT).includes(page));
}
