import { useSyncExternalStore } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { day, Named } from '@/components/tabs/today-stage';
import { useAccent } from '@/constants/theme';
import type { Held } from '@/lib/onboarding/first';
import { fitToday } from '@/lib/tabs/fit';
import { tabBar, useWindowInsets } from '@/lib/window-insets';

let arriving: Held | null = null;
const listeners = new Set<() => void>();

/** What onboarding ends on, for the way home to pick up: null once they're home. */
export function arrive(shot: Held | null) {
  arriving = shot;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useArriving = () => useSyncExternalStore(subscribe, () => arriving);

/** Where Today's picture will be on this screen. */
export function useTodayFit() {
  const { width, height } = useWindowDimensions();
  const insets = useWindowInsets();
  return fitToday(width, height - tabBar(insets.bottom), insets.top).fit;
}

/** Today's page with only its picture on it: what onboarding ends as, and what Today comes in from. */
export function Arrival({ shot }: { shot: Held }) {
  const paper = usePaper();
  const accent = useAccent();
  const fit = useTodayFit();
  const tone = day[paper.dark ? 'dark' : 'light'];
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: paper.page }]}>
      <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: `radial-gradient(${day.at}, ${tone}, ${tone}00)` }]} />
      <Named fit={fit} dark={paper.dark} accent={accent} shot={shot} />
    </View>
  );
}
