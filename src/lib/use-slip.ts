import { useRef } from 'react';

/** A second tap this soon is a slip: the first has already changed what's under the finger. */
export const SLIP = 500;

/** What a button does, but not for a tap that slips in right after one. */
export function useSlip(does: () => void): () => void {
  const at = useRef(0);
  return () => {
    const now = Date.now();
    if (now - at.current < SLIP) return;
    at.current = now;
    does();
  };
}
