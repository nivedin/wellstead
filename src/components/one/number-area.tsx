import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';

import { TAP } from '@/components/body/body-view';
import type { Fit } from '@/lib/one/scenes';

/** The stretch of the stage that answers for the number, and how far down it the number itself reaches. */
const TOP = 132;
const FOOT = 618;
const NUMBER = 330;
/** How far a finger goes sideways for one step. */
const DRAG = 34;

type Props = {
  fit: Fit;
  /** What it is and how it stands, said aloud. */
  label: string;
  value: string;
  /** A tap, and whether it was on the number. */
  onTap?: (onNumber: boolean) => void;
  /** One step up or down: dragged across, or by a screen reader. */
  onStep?: (direction: 1 | -1) => void;
};

/** What's under the number and the bar, to tap and to drag across. A screen reader finds the number here. */
export function NumberArea({ fit, label, value, onTap, onStep }: Props) {
  const from = useRef(0);
  const pan = usePanGesture({
    runOnJS: true,
    enabled: onStep !== undefined,
    activeOffsetX: [-14, 14],
    failOffsetY: [-18, 18],
    onActivate: (e) => {
      // The first step counts from where the finger went down.
      from.current = e.translationX - Math.sign(e.translationX) * 14;
    },
    onUpdate: (e) => {
      const by = e.translationX - from.current;
      if (Math.abs(by) < DRAG) return;
      const direction = by > 0 ? 1 : -1;
      from.current += direction * DRAG;
      onStep?.(direction);
    },
  });
  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: TAP,
    enabled: onTap !== undefined,
    onActivate: (e) => onTap?.(e.y < (NUMBER - TOP) * fit.k),
  });
  const gestures = useExclusiveGestures(pan, tap);
  return (
    <GestureDetector gesture={gestures}>
      <View
        accessible
        accessibilityRole={onStep ? 'adjustable' : onTap ? 'button' : 'text'}
        accessibilityLabel={label}
        accessibilityValue={{ text: value }}
        accessibilityActions={[
          ...(onStep ? [{ name: 'increment' }, { name: 'decrement' }] : []),
          ...(onTap ? [{ name: 'activate' }] : []),
        ]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (actionName === 'activate') onTap?.(true);
          else onStep?.(actionName === 'increment' ? 1 : -1);
        }}
        style={[styles.area, { top: fit.y + TOP * fit.k, height: (FOOT - TOP) * fit.k }]}
      />
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ area: { position: 'absolute', left: 0, right: 0 } });
