import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { CARD_HEIGHT, CARD_WIDTH } from './card-parts';
import type { PhotoFrame } from './photo-card';

/** A neighbour's size beside the card in the middle. */
const PEEK = 0.918;
/** Between a card and its neighbour, on screen. */
const GAP = 12;
/** Side room on screen, where the neighbours show. */
const SIDES = 42;
const settle = { duration: 400, dampingRatio: 1 };

const clamp = (value: number, low: number, high: number) => {
  'worklet';
  return Math.min(Math.max(value, low), high);
};

type Props = {
  count: number;
  initial: number;
  onIndex: (index: number) => void;
  /** The card at `index`, at its own size: drawn into the picture. */
  card: (index: number) => ReactNode;
  /** Behind a card, never in its picture. */
  behind?: (index: number) => ReactNode;
  /** While the photo card is in the middle with a photo: dragging moves the photo, then the cards. */
  framing: { active: boolean; frame: PhotoFrame; cover: { width: number; height: number } | null };
  /** Set by the screen to show a card: tapping a dot or a neighbour. */
  go: SharedValue<number | null>;
};

/** The cards side by side, the one in the middle shown as it will be shared, its neighbours either side. */
export function SharePager({ count, initial, onIndex, card, behind, framing, go }: Props) {
  const reduceMotion = useReducedMotion();
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const scale = box ? Math.min((box.width - SIDES * 2) / CARD_WIDTH, box.height / CARD_HEIGHT) : 0;
  const step = (CARD_WIDTH * scale * (1 + PEEK)) / 2 + GAP;

  const position = useSharedValue(initial);
  const fade = useSharedValue(1);
  const from = useSharedValue(initial);
  const drag = useSharedValue(initial);
  const photoFrom = useSharedValue({ x: 0, y: 0, scale: 1 });
  const framingNow = useSharedValue(false);
  const cover = useSharedValue({ width: CARD_WIDTH, height: CARD_HEIGHT });
  const sizes = useSharedValue({ scale, step });

  useEffect(() => {
    framingNow.set(framing.active);
    if (framing.cover) cover.set(framing.cover);
  }, [framing.active, framing.cover, framingNow, cover]);
  useEffect(() => sizes.set({ scale, step }), [scale, step, sizes]);

  const { frame } = framing;

  const moveTo = (target: number, velocity = 0) => {
    'worklet';
    const to = clamp(target, 0, count - 1);
    if (reduceMotion) {
      fade.set(withSequence(withTiming(0, { duration: 90 }), withTiming(1, { duration: 160 })));
      position.set(withSequence(withTiming(position.get(), { duration: 90 }), withTiming(to, { duration: 0 })));
    } else {
      position.set(withSpring(to, { ...settle, velocity }));
    }
  };

  // A dot or a neighbour tapped.
  useAnimatedReaction(
    () => go.get(),
    (target) => {
      if (target === null) return;
      moveTo(target);
      go.set(null);
    },
  );

  useAnimatedReaction(
    () => Math.round(position.get()),
    (now, before) => {
      if (before !== null && now !== before) scheduleOnRN(onIndex, now);
    },
  );

  const rubber = (value: number) => {
    'worklet';
    if (value < 0) return value * 0.3;
    if (value > count - 1) return count - 1 + (value - (count - 1)) * 0.3;
    return value;
  };

  const keepCovered = (x: number, y: number, zoom: number) => {
    'worklet';
    const room = cover.get();
    const maxX = Math.max(0, (room.width * zoom - CARD_WIDTH) / 2);
    const maxY = Math.max(0, (room.height * zoom - CARD_HEIGHT) / 2);
    return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
  };

  const pan = usePanGesture({
    minDistance: 6,
    onBegin: () => {
      'worklet';
      cancelAnimation(position);
      from.set(position.get());
      drag.set(position.get());
      photoFrom.set({ x: frame.x.get(), y: frame.y.get(), scale: frame.scale.get() });
    },
    onUpdate: (e) => {
      'worklet';
      const { scale: k, step: s } = sizes.get();
      if (k === 0) return;
      let over = e.translationX;
      if (framingNow.get()) {
        const start = photoFrom.get();
        const wantX = start.x + e.translationX / k;
        const kept = keepCovered(wantX, start.y + e.translationY / k, frame.scale.get());
        frame.x.set(kept.x);
        frame.y.set(kept.y);
        over = (wantX - kept.x) * k;
      }
      drag.set(from.get() - over / s);
      if (!reduceMotion) position.set(rubber(drag.get()));
    },
    onDeactivate: (e) => {
      'worklet';
      const { step: s } = sizes.get();
      const moved = drag.get() - from.get();
      const flick = s > 0 ? -e.velocityX / s : 0;
      let target = Math.round(from.get());
      if (moved > 0.2 || (moved > 0.02 && flick > 0.8)) target += 1;
      else if (moved < -0.2 || (moved < -0.02 && flick < -0.8)) target -= 1;
      moveTo(target, flick);
    },
  });

  const pinch = usePinchGesture({
    onBegin: () => {
      'worklet';
      photoFrom.set({ x: frame.x.get(), y: frame.y.get(), scale: frame.scale.get() });
    },
    onUpdate: (e) => {
      'worklet';
      if (!framingNow.get()) return;
      const zoom = clamp(photoFrom.get().scale * e.scale, 1, 4);
      frame.scale.set(zoom);
      const kept = keepCovered(frame.x.get(), frame.y.get(), zoom);
      frame.x.set(kept.x);
      frame.y.set(kept.y);
    },
  });

  const gesture = useSimultaneousGestures(pan, pinch);

  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.box} onLayout={(e) => setBox(e.nativeEvent.layout)}>
        {box &&
          Array.from({ length: count }, (_, i) => (
            <Slot
              key={i}
              index={i}
              position={position}
              fade={fade}
              scale={scale}
              step={step}
              box={box}
              onPress={() => go.set(i)}>
              {behind?.(i)}
              {card(i)}
            </Slot>
          ))}
      </View>
    </GestureDetector>
  );
}

function Slot({
  index,
  position,
  fade,
  scale,
  step,
  box,
  onPress,
  children,
}: {
  index: number;
  position: SharedValue<number>;
  fade: SharedValue<number>;
  scale: number;
  step: number;
  box: { width: number; height: number };
  onPress: () => void;
  children: ReactNode;
}) {
  const [middle, setMiddle] = useState(false);
  useAnimatedReaction(
    () => Math.abs(index - position.get()) < 0.5,
    (now, before) => {
      if (now !== before) scheduleOnRN(setMiddle, now);
    },
  );
  const placed = useAnimatedStyle(() => {
    const offset = index - position.get();
    const away = Math.min(Math.abs(offset), 1.5);
    return {
      opacity: interpolate(away, [0, 1, 1.5], [1, 0.42, 0]) * (away < 0.5 ? fade.get() : 1),
      zIndex: away < 0.5 ? 2 : 1,
      transform: [{ translateX: offset * step }, { scale: scale * interpolate(away, [0, 1], [1, PEEK], 'clamp') }],
    };
  });

  return (
    <Animated.View
      style={[styles.slot, { left: (box.width - CARD_WIDTH) / 2, top: (box.height - CARD_HEIGHT) / 2 }, placed]}
      pointerEvents="box-none">
      {/* Never one element itself: the middle card's own parts, such as the photo button, stay reachable. */}
      <Pressable
        onPress={onPress}
        disabled={middle}
        accessible={false}
        importantForAccessibility={middle ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!middle}
        style={[styles.frame, { borderRadius: scale > 0 ? 24 / scale : 24 }]}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, overflow: 'hidden' },
  slot: { position: 'absolute', width: CARD_WIDTH, height: CARD_HEIGHT },
  frame: { flex: 1, overflow: 'hidden', borderCurve: 'continuous' },
});
