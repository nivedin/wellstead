import { useRef, useState } from 'react';

/**
 * What a finger has hold of, or nothing. A second touch can come before what the first did is drawn, and both are then
 * handled at once: what it does goes on from `latest()`, never from what's `drawn`.
 */
export function useTouched<T>() {
  const [drawn, setDrawn] = useState<T | null>(null);
  const touched = useRef<T | null>(null);
  return {
    drawn,
    /** As the last touch left it. */
    latest: () => (drawn === null ? null : touched.current),
    set: (next: T | null) => {
      touched.current = next;
      setDrawn(next);
    },
    /** Lets go of it while drawing, as what it was of has gone. */
    drop: () => setDrawn(null),
  };
}
