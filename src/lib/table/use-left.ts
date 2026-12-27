import { useEffect, useState } from 'react';

/** What's said of a number waits for this long a pause in the typing. */
const SETTLES = 260;

/** A number as it was till it's been left alone for a moment, while it's being typed; one under `least` isn't there yet. */
export function useLeft(value: number, typing: boolean, least: number): number {
  const [settled, setSettled] = useState(value);
  if (!typing && settled !== value) setSettled(value);
  useEffect(() => {
    if (!typing || value < least) return;
    const timer = setTimeout(() => setSettled(value), SETTLES);
    return () => clearTimeout(timer);
  }, [value, typing, least]);
  return typing ? settled : value;
}
