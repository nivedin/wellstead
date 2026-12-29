import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useLayoutEffect } from 'react';
import { BackHandler } from 'react-native';

import { isGliding } from '@/components/glide/glide';

/**
 * Hears Android's back till what's given back is called. The last to hear it is asked first, and one that says false
 * leaves it to the others. While a page is still coming none of them is: that's kept for it till it's there (`GlideLayer`).
 */
function hear(back: () => unknown) {
  const pressed = BackHandler.addEventListener('hardwareBackPress', () => !isGliding() && back() !== false);
  return () => pressed.remove();
}

/**
 * What Android's back does on a page instead of leaving it, `when` there's something else for it to do. Only while it's
 * the one in front: what's open over it has its own way out.
 */
export function useBack(does: () => void, when = true) {
  const back = useEffectEvent(does);
  const hears = useIsFocused() && when;
  useEffect(() => {
    if (hears) return hear(() => void back());
  }, [hears]);
}

/**
 * How Android's back leaves a page that's left in a way of its own, once nothing on it is there to be put away first
 * (`useBack`). False leaves it to the system.
 */
export function useBackOut(does: () => unknown, when = true) {
  const back = useEffectEvent(does);
  const hears = useIsFocused() && when;
  // Before any of those has begun to.
  useLayoutEffect(() => {
    if (hears) return hear(() => back());
  }, [hears]);
}
