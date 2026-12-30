import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { release, turnBy, type Dial as Which, type Run } from '@/lib/onboarding/run';

/** A finger that's gone so far is turning it. One that's turned down leaves a finger that goes across it be: that's on its way to another page. */
type Range = [number, number];
const TURNS: Range = [-3, 3];
const DOWN: Range = [-5, 5];
const ACROSS: Range = [-8, 8];
const NEVER: Range = [-9999, 9999];
/** Nearer than this to a ring's middle a finger's way round it can't be told. */
const MIDDLE = 26;
const ROUND = 2 * Math.PI;

type Props = {
  run: SharedValue<Run | null>;
  dial: Which;
  /** It's turned to the left for more, or down, or round clockwise. */
  way: 'across' | 'down' | 'round';
  /** How far it is from one mark to the next: points, or for one that goes round how much of a turn. */
  mark: number;
  at: { left: number; top: number; width: number; height: number };
  enabled: boolean;
  /** For a screen reader: what it sets, what it's on, and a mark up or down. */
  label: string;
  value: string;
  onAdjust: (way: 1 | -1) => void;
  /** Types it instead, where it can be. */
  onType?: () => void;
  /** A hand has started to turn it. */
  onTurn: () => void;
  children?: ReactNode;
};

/** Where a finger turns what's drawn there: it follows, and runs on when flicked. */
export function Dial({ run, dial, way, mark, at, enabled, label, value, onAdjust, onType, onTurn, children }: Props) {
  const from = useSharedValue(0);
  const turning = useSharedValue(false);
  /** Where on its way round the finger was, and how much of that it's gone. */
  const angle = useSharedValue(0);
  const gone = useSharedValue(0);
  const middle = { x: at.width / 2, y: at.height / 2 };

  const pan = usePanGesture({
    enabled,
    activeOffsetX: way === 'down' ? NEVER : TURNS,
    activeOffsetY: way === 'down' ? DOWN : TURNS,
    failOffsetX: way === 'down' ? ACROSS : NEVER,
    onBegin: (e) => {
      'worklet';
      const now = run.get();
      if (!now) return;
      turning.set(false);
      from.set(now.turned[dial]);
      angle.set(Math.atan2(e.y - middle.y, e.x - middle.x));
      gone.set(0);
      // A touch stops it where it is.
      if (now.spinning || now.turning) turnBy(now, dial, now.turned[dial]);
    },
    onActivate: () => {
      'worklet';
      turning.set(true);
      scheduleOnRN(onTurn);
    },
    onUpdate: (e) => {
      'worklet';
      const now = run.get();
      if (!now) return;
      let by = way === 'across' ? -e.translationX / mark : e.translationY / mark;
      if (way === 'round') {
        const [x, y] = [e.x - middle.x, e.y - middle.y];
        const is = Math.atan2(y, x);
        const went = is - angle.get();
        angle.set(is);
        if (Math.hypot(x, y) > MIDDLE) gone.set(gone.get() + went - ROUND * Math.round(went / ROUND));
        by = gone.get() / ROUND / mark;
      }
      turnBy(now, dial, from.get() + by);
    },
    onDeactivate: (e) => {
      'worklet';
      const now = run.get();
      const speed = way === 'across' ? -e.velocityX : way === 'down' ? e.velocityY : 0;
      if (now) release(now, dial, speed / mark / 1000);
    },
    onFinalize: () => {
      'worklet';
      const now = run.get();
      // Only stopped, not turned.
      if (now && !turning.get() && now.turned[dial] % 1 !== 0 && !now.exact) release(now, dial, 0);
      turning.set(false);
    },
  });

  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, ...(onType ? [{ name: 'activate' }] : [])]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) =>
          actionName === 'activate' ? onType?.() : onAdjust(actionName === 'increment' ? 1 : -1)
        }
        style={[area, at]}>
        {children}
      </View>
    </GestureDetector>
  );
}

const area: ViewStyle = { position: 'absolute' };
