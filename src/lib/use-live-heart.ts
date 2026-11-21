import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { cleanHeart, heartWindow, type HeartSample } from './heart';
import { listenWatchHeart, onWatchHeart } from './watch-link';
import { HEART_ASK, HEART_STALE } from './watch-sync';

type Heard = { workoutId: string; node: string; samples: HeartSample[]; at: number };

/**
 * The last two minutes of heart rate a watch is measuring for `workoutId`, newest last, while
 * `listening` and the app is in front; null without a message in the last `HEART_STALE`. Kept in
 * memory only. Messages come from the first watch that sent one, so two never zig-zag into one line.
 */
export function useLiveHeart(workoutId: string, listening: boolean): HeartSample[] | null {
  // Read early, the state can still be unknown; only the background stops it.
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const [heard, setHeard] = useState<Heard | null>(null);

  useEffect(() => {
    const change = AppState.addEventListener('change', (state) => setActive(state !== 'background'));
    return () => change.remove();
  }, []);

  const on = listening && active;
  useEffect(() => {
    if (!on) return;
    // The watch answers for 45 s after each ask; there's no stop, so a killed app costs nothing.
    listenWatchHeart();
    const asking = setInterval(listenWatchHeart, HEART_ASK);
    const messages = onWatchHeart((heart, node) => {
      if (heart.workout_id !== workoutId) return;
      const samples = heartWindow(cleanHeart(heart.samples));
      if (samples.length === 0) return;
      setHeard((held) =>
        held && held.workoutId === workoutId && held.node !== node && Date.now() - held.at < HEART_STALE
          ? held
          : { workoutId, node, samples, at: Date.now() },
      );
    });
    return () => {
      clearInterval(asking);
      messages.remove();
    };
  }, [on, workoutId]);

  // A number the watch has stopped sending isn't live any more.
  useEffect(() => {
    if (!heard) return;
    const timer = setTimeout(() => setHeard(null), Math.max(0, heard.at + HEART_STALE - Date.now()));
    return () => clearTimeout(timer);
  }, [heard]);

  return on && heard?.workoutId === workoutId ? heard.samples : null;
}
