import { useSyncExternalStore } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { makeMutable } from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { CloseUp } from '@/components/tabs/close-up';
import { useAccent } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import type { Held } from '@/lib/onboarding/first';
import { fitToday, lettersFoot } from '@/lib/tabs/fit';
import { tabBar, useWindowInsets } from '@/lib/window-insets';

let arriving: Held | null = null;
const listeners = new Set<() => void>();
/** Whether Today has what's on it, under that. */
export const landed = makeMutable(false);

/** What onboarding ends on, for the way home to pick up: null once they're home. */
export function arrive(shot: Held | null) {
  arriving = shot;
  landed.set(false);
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useArriving = () => useSyncExternalStore(subscribe, () => arriving);

/** Today's page with only its picture on it, where Today will have it: what onboarding ends as, and what Today comes in from. */
export function Arrival({ shot: { name, near, glow } }: { shot: Held }) {
  const paper = usePaper();
  const accent = useAccent();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useWindowInsets();
  const fit = fitToday(width, height - tabBar(insets.bottom), insets.top);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: paper.page }]}>
      <CloseUp
        lit={{ near, glow, air: 'plain' }}
        big={{ kind: 'name', text: name }}
        dark={paper.dark}
        accent={accent}
        fit={fit.fit}
        // Over the two lines a first workout has.
        foot={lettersFoot(fit, 2, Math.min(MAX_TEXT_SCALE, fontScale))}
        there
        inView
      />
    </View>
  );
}
