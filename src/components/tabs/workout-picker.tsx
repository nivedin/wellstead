import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { TAP } from '@/components/body/body-view';
import { Glides } from '@/components/glide/glide';
import { usePaper } from '@/components/one/paper';
import { heavyWidth } from '@/lib/system-font';
import { NAME, type StandFit } from '@/lib/tabs/fit';
import { dragged, letGo, middlesOf, NAME_GAP, nameAt, nameSeen, rowAt } from '@/lib/tabs/strip';
import { WORKOUT } from '@/lib/tabs/turntable';
import { firstNames } from '@/lib/today';
import type { Offer } from '@/lib/use-offers';

import { Standing } from './turntable';
import type { TurntableScene } from './turntable-scene';

/** How the names come to rest. */
const RESTS = { duration: 420, easing: Easing.bezier(0.32, 0.72, 0, 1) };
/** A finger takes the body with it, by so many radians a point. */
const TURN = 0.007;
/** The names are gone at the screen's sides, and whole so far in: the chosen one has the room between. */
const FADE = 44;

/** With Reduce Motion they fade out as they were and in as they are. */
const LEAVES = { duration: 110, reduceMotion: ReduceMotion.Never };
const COMES = { duration: 220, reduceMotion: ReduceMotion.Never };

const keyOf = ({ template }: Offer) => template?.id ?? 'new';

/** How large a name is, how much closer its letters are, and how small it's made before it's cut short. */
const SIZE = 40;
const TRACK = -1.36;
const LEAST = 0.5;

type Props = {
  offers: Offer[];
  /** Another folder's come in where they are. */
  of: string;
  /** The chosen one, and which came to be. */
  front: number;
  onFront: (i: number) => void;
  /** The chosen one was tapped. */
  onOpen: () => void;
  fit: StandFit;
  width: number;
  /** Where on the page a finger can move them from. */
  top: number;
  /** The tab has been opened, so the body's worth making. */
  opened: boolean;
  /** The chosen one's name is the workout's that the button opens: it goes there with it. */
  goes: boolean;
};

/** One body, and the workouts' names in a row under it. A finger along either goes to the next one, and the body stands for that. */
export function WorkoutPicker({ offers, of, front, onFront, onOpen, fit, width, top, opened, goes }: Props) {
  const paper = usePaper();
  const still = useReducedMotion();
  const last = offers.length - 1;
  const p = useSharedValue(front);
  /** Where that's going, or already is. */
  const aim = useSharedValue(front);
  const light = useSharedValue(1);
  const body = useRef<TurntableScene | null>(null);

  // How wide each name is: known once they've been laid out, before they're seen.
  const written = [width, ...offers.map((offer) => offer.name)].join('\n');
  const [names, setNames] = useState<{ of: string; widths: number[] }>({ of: '', widths: [] });
  const widths = names.of === written ? names.widths : [];
  const middles = middlesOf(widths);

  // Another can be chosen without a finger on them: from their list, or as they come and go.
  const row = `${of} ${offers.map(keyOf).join()}`;
  const chosen = useRef({ row, front });
  useEffect(() => {
    const was = chosen.current;
    if (was.row === row && was.front === front) return;
    chosen.current = { row, front };
    aim.set(front);
    if (was.row === row) {
      p.set(withTiming(front, RESTS));
      return;
    }
    cancelAnimation(p);
    p.set(front);
    if (was.row.startsWith(`${of} `)) return;
    light.set(0);
    light.set(withTiming(1, COMES));
  }, [row, of, front, p, aim, light]);

  const turn = (by: number) => body.current?.drag(by);
  /** They've been let go of, or sent there. */
  const landed = (to: number) => {
    const { facing } = (offers[to] ?? offers[last]).stand;
    body.current?.release(0);
    if (still) body.current?.turnNow(facing);
    else body.current?.turnTo(facing);
    if (to === chosen.current.front) return;
    chosen.current = { row, front: to };
    Haptics.selectionAsync();
    onFront(to);
  };
  const go = (to: number) => {
    'worklet';
    aim.set(to);
    if (!still) {
      p.set(withTiming(to, RESTS));
      scheduleOnRN(landed, to);
      return;
    }
    light.set(
      withTiming(0, LEAVES, (finished) => {
        'worklet';
        if (!finished) return;
        p.set(to);
        scheduleOnRN(landed, to);
        light.set(withTiming(1, COMES));
      }),
    );
  };

  const from = useSharedValue(0);
  const slop = useSharedValue(0);
  const on = useSharedValue<'body' | 'names'>('body');
  /** A finger's on them, and hasn't been told where they go yet. */
  const held = useSharedValue(false);
  const pan = usePanGesture({
    enabled: last > 0,
    activeOffsetX: [-7, 7],
    failOffsetY: [-10, 10],
    onBegin: (e) => {
      'worklet';
      cancelAnimation(p);
      from.set(p.get());
      on.set(e.y + top < fit.names ? 'body' : 'names');
      held.set(true);
    },
    onActivate: (e) => {
      'worklet';
      slop.set(e.translationX);
    },
    onUpdate: (e) => {
      'worklet';
      p.set(dragged(from.get(), e.translationX - slop.get(), last));
      if (!still) scheduleOnRN(turn, e.changeX * TURN);
    },
    onDeactivate: (e) => {
      'worklet';
      held.set(false);
      go(letGo(aim.get(), e.translationX - slop.get(), e.velocityX, last, on.get()));
    },
    onFinalize: () => {
      'worklet';
      // A finger that only stopped them lets them go on.
      if (held.get() && p.get() !== aim.get()) go(aim.get());
      held.set(false);
    },
  });

  const tapped = (x: number, y: number, at: number) => {
    const now = chosen.current.front;
    const i = y + top < fit.names ? now : nameAt(x - width / 2, at, middles, widths);
    if (i === now) onOpen();
    else if (i !== null) go(i);
  };
  const tap = useTapGesture({
    maxDuration: 600,
    // A finger that moves is on its way to scroll the page.
    maxDistance: TAP,
    onActivate: (e) => {
      'worklet';
      scheduleOnRN(tapped, e.x, e.y, p.get());
    },
  });
  const gestures = useExclusiveGestures(pan, tap);

  const act = ({ nativeEvent }: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === 'activate') return onOpen();
    const to = Math.min(last, Math.max(0, front + (nativeEvent.actionName === 'increment' ? 1 : -1)));
    if (to !== front) go(to);
  };
  const lit = useAnimatedStyle(() => ({ opacity: light.get() }));
  const { name, holds, size, last: when, stand } = offers[front] ?? offers[last];

  return (
    <>
      {/* A workout's own page has it near, and that comes from here. */}
      <Glides as="body" look={{ of: 'stand', view: WORKOUT, framing: stand.framing }} style={[styles.body, fit.body]}>
        <View />
      </Glides>
      <Animated.View pointerEvents="none" style={[styles.body, fit.body, lit]}>
        {opened && (
          <Standing
            stand={stand}
            onOpen={(scene) => {
              body.current = scene;
            }}
          />
        )}
      </Animated.View>
      <GestureDetector gesture={gestures}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Workouts"
          accessibilityValue={{ text: [name, firstNames(holds), size, when].filter(Boolean).join(', ') }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
          onAccessibilityAction={act}
          style={[styles.surface, { top, height: fit.names + NAME - top }]}>
          <Animated.View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[styles.names, { top: fit.names - top }, lit]}>
            <Names
              offers={offers}
              goes={goes ? front : null}
              p={p}
              middles={middles}
              width={width}
              onLaidOut={(all) => setNames({ of: written, widths: all })}
            />
            <View style={[styles.side, styles.left, { experimental_backgroundImage: `linear-gradient(90deg, ${paper.page}, ${paper.page}00)` }]} />
            <View style={[styles.side, styles.right, { experimental_backgroundImage: `linear-gradient(90deg, ${paper.page}00, ${paper.page})` }]} />
          </Animated.View>
        </View>
      </GestureDetector>
    </>
  );
}

type NamesProps = {
  offers: Offer[];
  /** The one that goes on to the workout's page. */
  goes: number | null;
  p: SharedValue<number>;
  /** Empty until they've been laid out. */
  middles: number[];
  width: number;
  onLaidOut: (widths: number[]) => void;
};

/** Their names in a row, the chosen one in the middle. */
function Names({ offers, goes, p, middles, width, onLaidOut }: NamesProps) {
  const row = useRef<ComponentRef<typeof View>>(null);
  const ready = middles.length === offers.length;
  const measured = useEffectEvent(() => {
    const all = [...(row.current?.children ?? [])];
    onLaidOut(all.map((name) => name.getBoundingClientRect().width));
  });
  useLayoutEffect(() => {
    if (!ready) measured();
  }, [ready]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: ready ? width / 2 + rowAt(p.get(), middles) : 0 }] }));
  return (
    <Animated.View ref={row} style={[styles.row, !ready && styles.unseen, move]}>
      {offers.map((offer, i) => (
        <Name
          key={keyOf(offer)}
          name={offer.name}
          i={i}
          p={p}
          widest={width - 2 * FADE}
          along={i === goes && ready ? width / 2 + rowAt(i, middles) : null}
        />
      ))}
    </Animated.View>
  );
}

type NameProps = {
  name: string;
  i: number;
  p: SharedValue<number>;
  widest: number;
  /** How far the row has taken it, for the one that goes on to its own page. */
  along: number | null;
};

function Name({ name, i, p, widest, along }: NameProps) {
  const paper = usePaper();
  const seen = useAnimatedStyle(() => ({ opacity: nameSeen(i, p.get()) }));
  const text = (
    <Text
      allowFontScaling={false}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={LEAST}
      style={[styles.name, { color: paper.ink, maxWidth: widest }]}>
      {name}
    </Text>
  );
  // As small as that has made it.
  const shrunk = widest / (heavyWidth(name, SIZE) + TRACK * name.length + 2);
  const size = SIZE * Math.min(1, Math.max(LEAST, shrunk));
  return (
    <Animated.View style={seen}>
      <Glides as={along === null ? null : 'name'} along={along ?? 0} look={{ of: 'text', node: text, size, line: NAME }}>
        {text}
      </Glides>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  body: { position: 'absolute' },
  surface: { position: 'absolute', left: 0, right: 0 },
  names: { position: 'absolute', left: 0, right: 0, height: NAME, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: NAME_GAP },
  unseen: { opacity: 0 },
  // A little wider than its letters: Android cuts off what leans out of a tight line.
  name: { fontSize: SIZE, lineHeight: NAME, fontWeight: '700', letterSpacing: TRACK, paddingHorizontal: 1 },
  side: { position: 'absolute', top: 0, bottom: 0, width: FADE },
  left: { left: 0 },
  right: { right: 0 },
});
