import { useEffect, useState } from 'react';

/** What `value` has been for so long: one that's only passed on the way to another is left out. Undefined is told at once. */
export function useSettled<T>(value: T | undefined, ms: number): T | undefined {
  const [settled, setSettled] = useState(value);
  if (value === undefined && settled !== undefined) setSettled(undefined);
  useEffect(() => {
    if (value === undefined) return;
    const wait = setTimeout(() => setSettled(() => value), ms);
    return () => clearTimeout(wait);
  }, [value, ms]);
  return value === undefined ? undefined : settled;
}
