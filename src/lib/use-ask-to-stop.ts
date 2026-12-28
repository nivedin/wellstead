import { router, usePreventRemove } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import type { useConfirm } from '@/components/confirm';

/**
 * Asks before a page is left while the AI's at work for it: what it writes would be lost with the page. If it's done by
 * the time that's answered, the page stays, with what came, and the question goes. Returns whether the page is still
 * open, for what comes back after it was left.
 */
export function useAskToStop(
  working: boolean,
  [confirm, , takeBack]: ReturnType<typeof useConfirm>,
  words: { title: string; cancel: string },
): () => boolean {
  const [leaving, setLeaving] = useState(false);
  const still = useRef(working);
  const done = useEffectEvent(() => takeBack(words.title));
  useEffect(() => {
    still.current = working;
    if (!working) done();
  }, [working]);
  // Only after the render that lets the guard below out.
  useEffect(() => {
    if (leaving) router.back();
  }, [leaving]);
  usePreventRemove(working && !leaving, async () => {
    if ((await confirm({ ...words, action: 'Stop' })) && still.current) setLeaving(true);
  });
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  return () => open.current;
}
