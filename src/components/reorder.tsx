import * as Haptics from 'expo-haptics';
import { createContext, use, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, Text, View, type ColorValue } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { radius, spacing, useColors } from '@/constants/theme';
import { fadeIn, fadeOut } from '@/lib/motion';

export type ReorderItem = { id: string; title: string; badge?: string };

type Controller = {
  /** Finger position in window coordinates. */
  finger: SharedValue<number>;
  holding: SharedValue<boolean>;
  start: (index: number, y: number) => void;
  end: () => void;
};

const ReorderContext = createContext<Controller | null>(null);

const ROW = 52;
const GAP = spacing.sm;

/**
 * Hosts long-press reordering for a list of cards. While an item is held, every card collapses to
 * its name and the held one follows the finger; on release the list moves it and expands again.
 */
export function ReorderArea({
  items,
  onMove,
  onDragging,
  ink,
  children,
}: {
  items: ReorderItem[];
  onMove: (id: string, toIndex: number) => void;
  /** Told when a card is picked up and once it's been put down, for what's drawn over the list to give way. */
  onDragging?: (dragging: boolean) => void;
  /** The names' colour, where the cards don't have them in the accent. */
  ink?: ColorValue;
  children: ReactNode;
}) {
  const c = useColors();
  const area = useRef<ComponentRef<typeof View>>(null);
  const [dragging, setDragging] = useState(false);

  const finger = useSharedValue(0);
  const holding = useSharedValue(false);
  const released = useSharedValue(false);
  const from = useSharedValue(-1);
  // Geometry, in the area's own coordinates: where the list starts, the row pitch, the grab point.
  const origin = useSharedValue(0);
  const top = useSharedValue(0);
  const pitch = useSharedValue(ROW + GAP);
  const grab = useSharedValue(0);
  const count = useSharedValue(0);

  const dragY = useDerivedValue(() => {
    const y = finger.get() - origin.get() - top.get() - grab.get();
    return Math.min(Math.max(y, 0), (count.get() - 1) * pitch.get());
  });
  const target = useDerivedValue(() => (from.get() < 0 ? -1 : Math.round(dragY.get() / pitch.get())));

  const tick = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  useAnimatedReaction(
    () => target.get(),
    (next, previous) => {
      if (previous != null && previous >= 0 && next >= 0 && next !== previous) scheduleOnRN(tick);
    },
  );

  const start = (index: number, y: number) => {
    area.current?.measureInWindow((_x, areaY, _w, areaHeight) => {
      if (!holding.get()) return;
      const n = items.length;
      // Shrink the rows when there are too many to fit, so every slot stays reachable.
      const p = Math.min(ROW + GAP, (areaHeight - spacing.md * 2 + GAP) / n);
      const height = n * p - GAP;
      const local = y - areaY;
      const wanted = local - (index * p + (p - GAP) / 2);
      const maxTop = Math.max(spacing.md, areaHeight - spacing.md - height);
      const t = Math.min(Math.max(wanted, spacing.md), maxTop);
      origin.set(areaY);
      pitch.set(p);
      count.set(n);
      top.set(t);
      grab.set(Math.min(Math.max(local - t - index * p, 0), p - GAP));
      released.set(false);
      from.set(index);
      setDragging(true);
      onDragging?.(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    });
  };

  const end = () => {
    const index = from.get();
    if (index < 0) return;
    const to = target.get();
    released.set(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (to !== index) onMove(items[index].id, to);
    setTimeout(() => {
      from.set(-1);
      setDragging(false);
      onDragging?.(false);
    }, 140);
  };

  return (
    <ReorderContext value={{ finger, holding, start, end }}>
      <View ref={area} style={styles.area}>
        {children}
        {dragging && (
          <Animated.View
            entering={fadeIn(120)}
            exiting={fadeOut(160)}
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: c.background }]}>
            {items.map((item, i) => (
              <Row
                key={item.id}
                item={item}
                ink={ink ?? c.accent}
                index={i}
                from={from}
                target={target}
                dragY={dragY}
                top={top}
                pitch={pitch}
                released={released}
              />
            ))}
          </Animated.View>
        )}
      </View>
    </ReorderContext>
  );
}

function Row({
  item,
  ink,
  index,
  from,
  target,
  dragY,
  top,
  pitch,
  released,
}: {
  item: ReorderItem;
  ink: ColorValue;
  index: number;
  from: SharedValue<number>;
  target: SharedValue<number>;
  dragY: SharedValue<number>;
  top: SharedValue<number>;
  pitch: SharedValue<number>;
  released: SharedValue<boolean>;
}) {
  const c = useColors();
  const style = useAnimatedStyle(() => {
    const f = from.get();
    const t = target.get();
    const p = pitch.get();
    if (index === f) {
      const y = released.get() ? withTiming(t * p, { duration: 120 }) : dragY.get();
      return {
        top: top.get(),
        height: p - GAP,
        transform: [{ translateY: y }, { scale: 1.03 }],
        zIndex: 1,
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
      };
    }
    // The others slide to make room where the held card would land.
    let slot = index;
    if (f < t && index > f && index <= t) slot = index - 1;
    if (f > t && index >= t && index < f) slot = index + 1;
    return {
      top: top.get(),
      height: p - GAP,
      transform: [{ translateY: withTiming(slot * p, { duration: 150 }) }, { scale: 1 }],
      zIndex: 0,
      boxShadow: 'none',
    };
  });

  return (
    <Animated.View style={[styles.row, { backgroundColor: c.surface }, style]}>
      {item.badge && (
        <View style={[styles.badge, { backgroundColor: c.accentTint }]}>
          <Text style={[styles.badgeText, { color: c.accent }]}>{item.badge}</Text>
        </View>
      )}
      <Text style={[styles.title, { color: ink }]} numberOfLines={1}>
        {item.title}
      </Text>
    </Animated.View>
  );
}

/** Wrap a card's name row: holding it picks the card up. Taps still reach the children. */
export function ReorderHandle({ index, children }: { index: number; children: ReactNode }) {
  const ctl = use(ReorderContext);
  if (!ctl) throw new Error('ReorderHandle must be inside a ReorderArea');
  const { finger, holding, start, end } = ctl;

  const pan = usePanGesture({
    activateAfterLongPress: 350,
    onActivate: (e) => {
      'worklet';
      finger.set(e.absoluteY);
      holding.set(true);
      scheduleOnRN(start, index, e.absoluteY);
    },
    onUpdate: (e) => {
      'worklet';
      finger.set(e.absoluteY);
    },
    onFinalize: () => {
      'worklet';
      if (!holding.get()) return;
      holding.set(false);
      scheduleOnRN(end);
    },
  });

  return (
    <GestureDetector gesture={pan}>
      <View collapsable={false}>{children}</View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1 },
  row: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.group,
    borderCurve: 'continuous',
  },
  badge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  title: { flex: 1, fontSize: 17, fontWeight: '600' },
});
