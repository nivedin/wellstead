import { useCallback, useEffect, useRef } from 'react';
import { GestureStateManager, usePanGesture } from 'react-native-gesture-handler';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { Area } from '@/lib/onboarding/layout';

import type { Finger } from './use-run';

/** So far across and it's a swipe; so far up or down first, and it isn't. */
const ACROSS = 9;
/** The page is all the way there over so many points more. */
const WIDE = 250;
/** A finger never takes it quite there, and past here, or going this fast, in points a second, it goes on by itself. */
const MOST = 0.985;
const ENOUGH = 0.42;
const FAST = 350;

type Options = {
  enabled: boolean;
  /** Where a finger that starts isn't swiping. */
  clear: readonly Area[];
  /** On to the next page, or back to the last: a finger has it from there. */
  onSwipe: (way: 1 | -1) => void;
};

/** A finger across the page takes the next one along, or the last one back. */
export function useSwipe(finger: SharedValue<Finger>, { enabled, clear, onSwipe }: Options) {
  const way = useSharedValue<1 | -1>(1);
  const began = useSharedValue(0);
  // The page changes while a finger's on it, and the gesture stays as it is.
  const swipeRef = useRef(onSwipe);
  useEffect(() => {
    swipeRef.current = onSwipe;
  });
  const swipe = useCallback((way: 1 | -1) => swipeRef.current(way), []);
  const kept = useSharedValue(clear);
  useEffect(() => kept.set(clear), [kept, clear]);
  return usePanGesture({
    enabled,
    activeOffsetX: [-ACROSS, ACROSS],
    failOffsetY: [-ACROSS, ACROSS],
    onTouchesDown: ({ handlerTag, changedTouches }) => {
      'worklet';
      const [{ x, y }] = changedTouches;
      for (const { left, right, top, foot } of kept.get())
        if (x > left && x < right && y > top && y < foot) return GestureStateManager.fail(handlerTag);
    },
    onBegin: (e) => {
      'worklet';
      began.set(e.x);
    },
    // How far it's gone counts from here, so which way is told by where it began.
    onActivate: (e) => {
      'worklet';
      way.set(e.x < began.get() ? 1 : -1);
      finger.set({ p: 0, lets: null });
      scheduleOnRN(swipe, way.get());
    },
    onUpdate: (e) => {
      'worklet';
      const far = (-e.translationX * way.get()) / WIDE;
      finger.set({ p: Math.min(MOST, Math.max(0, far)), lets: null });
    },
    onDeactivate: (e) => {
      'worklet';
      const { p } = finger.get();
      const speed = -e.velocityX * way.get();
      finger.set({ p, lets: !e.canceled && (speed > FAST || (p > ENOUGH && speed > -FAST)) });
    },
  });
}
