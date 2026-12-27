import { useWindowDimensions } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';

/** A swipe across the screen turns a body this far. */
const TURN_PER_SCREEN = Math.PI * 1.4;

type Turned = { drag: (radians: number) => void; release: (radiansPerSecond: number) => void };

/** Turns a body by a finger along it, sideways: up and down is left to the page, which scrolls. */
export function useTurning(body: () => Turned | null | undefined, onTurn?: () => void) {
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  return usePanGesture({
    runOnJS: true,
    activeOffsetX: [-10, 10],
    failOffsetY: [-14, 14],
    // The screen's left edge is the swipe back to the page before.
    hitSlop: { left: -24 },
    onActivate: onTurn,
    onUpdate: (e) => body()?.drag((e.changeX / width) * TURN_PER_SCREEN),
    onDeactivate: (e) => body()?.release(still ? 0 : (e.velocityX / width) * TURN_PER_SCREEN),
  });
}
