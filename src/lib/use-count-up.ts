import { useEffect, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

const COUNT_MS = 900;

/** Counts from zero up to `target`, once, easing out. Undefined is nothing to count, and with less motion it's there at once. */
export function useCountUp(target: number | undefined): number | undefined {
  const still = useReducedMotion();
  const counts = target !== undefined && !still;
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!counts) return;
    let frame = 0;
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / COUNT_MS);
      setValue(target * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, counts]);
  return counts ? value : target;
}
