import { useEffect, useState } from 'react';

/** A little past the second, as a timer can fire a moment early. */
const LATE = 8;

/**
 * Whole seconds counted up from `at` or, with `down`, left until it: 0 with nothing to count. It changes on the
 * second itself, so a big clock counts evenly. While it isn't `seen` it stands still, and is right again at once after.
 */
export function useSeconds(at: number | null, down = false, seen = true): number {
  const [now, setNow] = useState(Date.now);
  // A new start or end is read at once, not on the next second.
  const [was, setWas] = useState(at);
  if (was !== at) {
    setWas(at);
    setNow(Date.now);
  }
  useEffect(() => {
    if (at === null || !seen) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (down && time >= at) return;
      const next = down ? (at - time) % 1000 : 1000 - ((time - at) % 1000);
      timer = setTimeout(tick, next + LATE);
    };
    tick();
    return () => clearTimeout(timer);
  }, [at, down, seen]);
  if (at === null) return 0;
  return Math.max(0, down ? Math.ceil((at - now) / 1000) : Math.floor((now - at) / 1000));
}
