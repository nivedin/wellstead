import { useEffect, useState } from 'react';

/** What's said of a number waits for this long a pause in the typing, and longer where there's surely more to come. */
const SETTLES = 260;
const MORE = 1000;

/** A number as it was till it's been left alone for a moment, while it's being typed; one under `least` is most likely half typed. */
export function useLeft(value: number, typing: boolean, least: number): number {
  const [settled, setSettled] = useState(value);
  if (!typing && settled !== value) setSettled(value);
  useEffect(() => {
    if (!typing) return;
    const timer = setTimeout(() => setSettled(value), value < least ? MORE : SETTLES);
    return () => clearTimeout(timer);
  }, [value, typing, least]);
  return typing ? settled : value;
}
