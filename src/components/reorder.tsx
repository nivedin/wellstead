import * as Haptics from 'expo-haptics';
import { createContext, use, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

export type ReorderItem = { id: string; title: string; badge?: string };

type Handle = ComponentRef<typeof View>;
type Controller = {
  /** Where the finger took hold, on the screen, and how far it has gone since. */
  took: SharedValue<number>;
  moved: SharedValue<number>;
  holding: SharedValue<boolean>;
  start: (index: number, handle: Handle | null, y: number) => void;
  end: () => void;
};

const Context = createContext<Controller | null>(null);

/** How high a name is while one of them is moved. */
export const REORDER_ROW = 64;
/** A finger this near the end of what shows makes a longer list go on, at the most so far in a second. */
const NEAR = 84;
const SPEED = 640;
/** How long one that's let go of takes into its place. */
const LANDS = 130;

/** Where it all is, in the area's own measure. */
type Drag = {
  /** Which one's held, from 0; the last one that was, once it's been let go of. */
  from: SharedValue<number>;
  released: SharedValue<boolean>;
  /** Where it was taken hold of, how far into its name that is, and how far the finger has gone since. */
  at: SharedValue<number>;
  grab: SharedValue<number>;
  moved: SharedValue<number>;
  /** Where the list starts, and how many are in it. */
  top: SharedValue<number>;
  count: SharedValue<number>;
};

/** How far down the list the held one is. */
function carried({ at, moved, top, grab, count }: Drag): number {
  'worklet';
  return Math.min(Math.max(at.get() + moved.get() - top.get() - grab.get(), 0), (count.get() - 1) * REORDER_ROW);
}
/** The place it would land in. Worked out where it's asked for: a derived value is still the last drag's as a new one starts. */
function landsIn(drag: Drag): number {
  'worklet';
  return drag.from.get() < 0 ? -1 : Math.round(carried(drag) / REORDER_ROW);
}

type AreaProps = {
  items: ReorderItem[];
  onMove: (id: string, toIndex: number) => void;
  /** Told when one is picked up and once it's been put down, for what's drawn over the list to give way. */
  onDragging?: (dragging: boolean) => void;
  /** What the page has over the list and under it. */
  room?: { top: number; bottom: number };
  /** The list is only names already, `REORDER_ROW` high each, so they're moved right where they are. */
  names?: boolean;
  /** Told how much further down such a list has gone meanwhile. */
  onScrolled?: (by: number) => void;
  children: ReactNode;
};

/**
 * Hosts long-press reordering for a list. While one is held each is only its name, and the held one follows the
 * finger; on release the list moves it and is itself again.
 */
export function ReorderArea({
  items,
  onMove,
  onDragging,
  room = AROUND,
  names = false,
  onScrolled,
  children,
}: AreaProps) {
  const paper = usePaper();
  const area = useRef<Handle>(null);
  // As they were when one was picked up: the list itself changes under them as it's put down.
  const [held, setHeld] = useState<{ items: ReorderItem[]; from: number; above: number } | null>(null);
  /** Which one is up, and where the list was as it was taken. */
  const up = useRef<{ index: number; starts: number } | null>(null);
  const landing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(landing.current), []);

  const took = useSharedValue(0);
  const moved = useSharedValue(0);
  const holding = useSharedValue(false);
  const released = useSharedValue(true);
  const from = useSharedValue(-1);
  const at = useSharedValue(0);
  const grab = useSharedValue(0);
  const top = useSharedValue(0);
  const count = useSharedValue(0);
  const drag: Drag = { from, released, at, grab, moved, top, count };
  // How far up and down the list can go while it's longer than what shows.
  const least = useSharedValue(0);
  const most = useSharedValue(0);
  const shows = useSharedValue({ from: 0, to: 0 });

  const going = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (released.get()) return;
    const y = at.get() + moved.get();
    const { from: over, to: under } = shows.get();
    const pull = y < over + NEAR ? (over + NEAR - y) / NEAR : y > under - NEAR ? (under - NEAR - y) / NEAR : 0;
    if (pull === 0) return;
    const by = Math.min(1, Math.max(-1, pull)) * SPEED * ((timeSincePreviousFrame ?? 16) / 1000);
    top.set(Math.min(most.get(), Math.max(least.get(), top.get() + by)));
  }, false);

  const tick = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  useAnimatedReaction(
    () => (released.get() ? -1 : landsIn(drag)),
    (next, previous) => {
      if (previous != null && previous >= 0 && next >= 0 && next !== previous) scheduleOnRN(tick);
    },
  );

  const start = (index: number, handle: Handle | null, y: number) => {
    const [all, own] = [area.current?.getBoundingClientRect(), handle?.getBoundingClientRect()];
    if (!all || !own || !holding.get()) return;
    clearTimeout(landing.current);
    const [over, under] = [room.top, all.height - room.bottom];
    const height = items.length * REORDER_ROW;
    const taken = own.top - all.top + y;
    // Its name comes under the finger, with as many of the others in sight as there's room for.
    const [first, last] = [over, under - height].sort((a, b) => a - b);
    const starts = names
      ? own.top - all.top - index * REORDER_ROW
      : Math.min(Math.max(taken - (index + 0.5) * REORDER_ROW, first), last);
    at.set(taken);
    grab.set(Math.min(Math.max(taken - starts - index * REORDER_ROW, 0), REORDER_ROW));
    top.set(starts);
    least.set(Math.min(starts, under - height));
    most.set(Math.max(starts, over));
    shows.set({ from: over, to: under });
    count.set(items.length);
    released.set(false);
    from.set(index);
    going.setActive(height > under - over);
    up.current = { index, starts };
    setHeld({ items, from: index, above: names ? Math.max(starts, over) : 0 });
    onDragging?.(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };

  const end = () => {
    const taken = up.current;
    // Let go of before it was up.
    if (!taken) return;
    up.current = null;
    const [to, by] = [landsIn(drag), taken.starts - top.get()];
    released.set(true);
    going.setActive(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (names && by !== 0) onScrolled?.(by);
    if (to >= 0 && to !== taken.index) onMove(items[taken.index].id, to);
    landing.current = setTimeout(() => {
      setHeld(null);
      onDragging?.(false);
    }, LANDS + 10);
  };

  return (
    <Context value={{ took, moved, holding, start, end }}>
      <View ref={area} style={styles.area}>
        {children}
        {held && (
          <Animated.View
            // Over a list of names it's the same picture, so there's nothing to fade.
            entering={names ? undefined : fadeIn(120)}
            exiting={names ? undefined : fadeOut(160)}
            pointerEvents="none"
            style={[styles.names, { top: held.above, backgroundColor: paper.page }]}>
            {held.items.map((item, i) => (
              <Name
                key={item.id}
                item={item}
                index={i}
                grip={names}
                lifted={i === held.from}
                above={held.above}
                drag={drag}
              />
            ))}
          </Animated.View>
        )}
      </View>
    </Context>
  );
}

const AROUND = { top: 8, bottom: 8 };

type NameProps = {
  item: ReorderItem;
  index: number;
  grip: boolean;
  /** It's the one that's held. */
  lifted: boolean;
  /** Where in the area what they're all in starts. */
  above: number;
  drag: Drag;
};

function Name({ item, index, grip, lifted, above, drag }: NameProps) {
  const paper = usePaper();
  const style = useAnimatedStyle(() => {
    const [f, t] = [drag.from.get(), landsIn(drag)];
    const starts = { translateY: drag.top.get() - above };
    if (lifted) {
      const down = drag.released.get();
      return {
        transform: [
          starts,
          { translateY: down ? withTiming(t * REORDER_ROW, { duration: LANDS }) : carried(drag) },
          { scale: down ? withTiming(1, { duration: LANDS }) : 1.02 },
        ],
      };
    }
    // The others make room where the held one would land.
    const slot = f < t && index > f && index <= t ? index - 1 : f > t && index >= t && index < f ? index + 1 : index;
    return { transform: [starts, { translateY: withTiming(slot * REORDER_ROW, { duration: 150 }) }, { scale: 1 }] };
  });
  const under = useAnimatedStyle(() => ({ opacity: drag.released.get() ? withTiming(0, { duration: LANDS }) : 1 }));
  return (
    <Animated.View style={[styles.row, lifted && styles.lifted, style]}>
      {lifted && (
        <Animated.View entering={fadeIn(120)} style={StyleSheet.absoluteFill}>
          <Animated.View
            style={[
              styles.under,
              {
                backgroundColor: paper.sheet,
                boxShadow: paper.dark ? '0 14px 40px rgba(0, 0, 0, 0.5)' : '0 14px 34px rgba(20, 20, 40, 0.18)',
              },
              under,
            ]}
          />
        </Animated.View>
      )}
      <ReorderName title={item.title} badge={item.badge} />
      {grip && <Grip />}
    </Animated.View>
  );
}

/** One in the list while something in it is moved, and in a list of names always. */
export function ReorderName({ title, badge }: Pick<ReorderItem, 'title' | 'badge'>) {
  const c = useColors();
  const paper = usePaper();
  return (
    <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.title, { color: paper.ink }]}>
      {badge && <Text style={{ color: c.accent }}>{`${badge}\u00A0\u00A0`}</Text>}
      {title}
    </Text>
  );
}

/** What to take hold of. */
export function Grip() {
  const paper = usePaper();
  return <Icon ios="equal" android="drag_handle" size={21} weight="medium" color={paper.faint} />;
}

type HandleProps = {
  index: number;
  /** It's there for nothing else, so it's taken hold of at once. */
  now?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/** What to hold to pick one up. Taps still reach what's in it. */
export function ReorderHandle({ index, now = false, style, children }: HandleProps) {
  const controller = use(Context);
  if (!controller) throw new Error('ReorderHandle must be inside a ReorderArea');
  const { took, moved, holding, start, end } = controller;
  const own = useRef<Handle>(null);
  const begin = (y: number) => start(index, own.current, y);
  /** This one has hold of it. A grip is in a row that can be held too, and that gives up as the grip takes over. */
  const mine = useSharedValue(false);

  const pan = usePanGesture({
    activateAfterLongPress: now ? 20 : 350,
    onActivate: (e) => {
      'worklet';
      took.set(e.absoluteY);
      moved.set(0);
      mine.set(true);
      holding.set(true);
      scheduleOnRN(begin, e.y);
    },
    onUpdate: (e) => {
      'worklet';
      moved.set(e.absoluteY - took.get());
    },
    onFinalize: () => {
      'worklet';
      if (!mine.get()) return;
      mine.set(false);
      holding.set(false);
      scheduleOnRN(end);
    },
  });

  return (
    <GestureDetector gesture={pan}>
      <View ref={own} collapsable={false} style={style}>
        {children}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1 },
  names: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  // Its words are at the page's margin, whatever is drawn round them.
  row: {
    position: 'absolute',
    left: 8,
    right: 8,
    top: 0,
    height: REORDER_ROW,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  lifted: { zIndex: 1 },
  under: { flex: 1, borderRadius: 22, borderCurve: 'continuous' },
  title: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.62 },
});
