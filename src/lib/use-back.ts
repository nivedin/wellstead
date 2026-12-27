import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { BackHandler } from 'react-native';

/**
 * What Android's back does on a page instead of leaving it, `when` there's something else for it to do. Only while it's
 * the one in front: what's open over it has its own way out.
 */
export function useBack(does: () => void, when = true) {
  const focused = useIsFocused();
  const back = useEffectEvent(does);
  const hears = focused && when;
  useEffect(() => {
    if (!hears) return;
    const pressed = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => pressed.remove();
  }, [hears]);
}
