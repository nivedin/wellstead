import { useEffect, useState } from 'react';

/**
 * The current time in ms, refreshed every `intervalMs` while `active`. It's the time now from the
 * moment it turns active again, not what it last was, so a clock that resumes never shows a stale reading.
 */
export function useNow(active = true, intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now);
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (active) setNow(Date.now);
  }
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [active, intervalMs]);
  return now;
}
