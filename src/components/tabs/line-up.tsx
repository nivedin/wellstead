import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { usePaper } from '@/components/one/paper';
import { NAME, type LineFit } from '@/lib/tabs/fit';
import {
  BOX,
  dragged,
  NAME_GAP,
  namesAt,
  nameSeen,
  released,
  startsOf,
  WALL_SCALE,
  wallAt,
  wallGrows,
  whoAt,
} from '@/lib/tabs/line';
import { firstNames } from '@/lib/today';
import type { Person } from '@/lib/use-line-up';

import * as art from './art';
import { LineCanvas, ON_WALL } from './line-canvas';
import { EDGE, words } from './parts';
import { PrintView } from './print';

/** How the line comes to rest: after a tap on someone, and after a finger's let go of it. */
const TAPPED = 420;
const LET_GO = 380;
const comes = Easing.out(Easing.poly(4));
/** Everyone comes in sight, or falls into line again. */
export const WALL = { duration: 460, easing: Easing.bezier(0.32, 0.72, 0, 1) };
/** How far from the screen's side the names are gone. The one in front ends before they start to. */
const FADE = 56;

/** With Reduce Motion they fade out where they were and in where they are. */
const LEAVES = { duration: 110, reduceMotion: ReduceMotion.Never };
const COMES = { duration: 220, reduceMotion: ReduceMotion.Never };

/** They fade out, something changes, and they fade in again as it now is. */
export function fadeThrough(light: SharedValue<number>, change: () => void) {
  'worklet';
  light.set(
    withTiming(0, LEAVES, (finished) => {
      'worklet';
      if (!finished) return;
      change();
      light.set(withTiming(1, COMES));
    }),
  );
}

/** The part of each one's box their picture fills. */
const boxOf = ({ stance }: Person) => art.dark[`line-${stance.pose}-0` as keyof typeof art.dark];
const keyOf = ({ template }: Person) => template?.id ?? 'new';

type Props = {
  people: Person[];
  /** Another folder's line begins at its front. */
  of: string;
  /** Who's in front, and who came to be. */
  front: number;
  onFront: (i: number) => void;
  /** The one in front was tapped. */
  onOpen: () => void;
  /** Everyone's in sight, and one of them was tapped. */
  wall: boolean;
  onChoose: (i: number) => void;
  /** 0 in line, 1 with everyone in sight. */
  open: SharedValue<number>;
  /** Everyone's in sight, or was till a moment ago. */
  tiled: boolean;
  /** How much of them shows. */
  light: SharedValue<number>;
  fit: LineFit;
  width: number;
  /** Where on the page a finger can move them from. */
  top: number;
};

/** The line-up a finger moves through: who's in front is what Start starts. */
export function LineUp({ people, of, front, onFront, onOpen, wall, onChoose, open, tiled, light, fit, width, top }: Props) {
  const paper = usePaper();
  const still = useReducedMotion();
  const { k, x, y } = fit.fit;
  const last = people.length - 1;
  const p = useSharedValue(front);
  // Where each name starts in their row: known once they've been laid out, before they're seen.
  const written = [width, ...people.map((one) => one.name)].join('\n');
  const [names, setNames] = useState<{ of: string; starts: number[] }>({ of: '', starts: [] });
  const starts = names.of === written ? names.starts : [];

  // Someone else comes to stand in front without anyone having moved: another folder's line, or one that's changed.
  const line = `${of} ${people.map(keyOf).join()}`;
  const shown = useRef(line);
  useEffect(() => {
    if (shown.current === line) return;
    const other = !shown.current.startsWith(`${of} `);
    shown.current = line;
    cancelAnimation(p);
    p.set(front);
    if (!other) return;
    light.set(0);
    light.set(withTiming(1, COMES));
  }, [line, of, front, p, light]);

  const move = (to: number, duration: number) => {
    'worklet';
    if (!still) p.set(withTiming(to, { duration, easing: comes }));
    else
      fadeThrough(light, () => {
        'worklet';
        p.set(to);
      });
  };

  const came = (i: number) => {
    if (i === front) return;
    Haptics.selectionAsync();
    onFront(i);
  };
  useAnimatedReaction(
    () => Math.min(last, Math.max(0, Math.round(p.get()))),
    (is, was) => {
      if (was !== null && is !== was) scheduleOnRN(came, is);
    },
  );

  const from = useSharedValue(0);
  const slop = useSharedValue(0);
  /** A finger's on it, and hasn't been told where it goes yet. */
  const held = useSharedValue(false);
  const pan = usePanGesture({
    enabled: !wall,
    activeOffsetX: [-7, 7],
    failOffsetY: [-10, 10],
    onBegin: () => {
      'worklet';
      cancelAnimation(p);
      from.set(p.get());
      held.set(true);
    },
    onActivate: (e) => {
      'worklet';
      slop.set(e.translationX);
    },
    onUpdate: (e) => {
      'worklet';
      p.set(dragged(from.get(), (e.translationX - slop.get()) / k, last));
    },
    onDeactivate: (e) => {
      'worklet';
      held.set(false);
      move(released(p.get(), from.get(), e.velocityX / k, last), LET_GO);
    },
    onFinalize: () => {
      'worklet';
      // A finger that only stopped it lets it go on to whoever's nearest.
      if (held.get() && p.get() !== Math.round(p.get())) move(Math.min(last, Math.max(0, Math.round(p.get()))), LET_GO);
      held.set(false);
    },
  });

  const boxes = people.map(boxOf);
  const tapped = (at: number, down: number) => {
    const where = p.get();
    // On the names, whoever's name it is; over them, whoever stands there.
    const along = at - EDGE - namesAt(where, starts);
    const i =
      down + top >= fit.names
        ? starts.findLastIndex((start) => along >= start - NAME_GAP / 2)
        : whoAt((at - x) / k, (down + top - y) / k, where, boxes, paper.dark);
    if (i === null || i < 0) return;
    if (i === front) onOpen();
    else move(i, TAPPED);
  };
  // With everyone in sight each of them is a button of their own.
  const tap = useTapGesture({
    enabled: !wall,
    maxDuration: 600,
    onActivate: (e) => {
      'worklet';
      scheduleOnRN(tapped, e.x, e.y);
    },
  });
  const gestures = useExclusiveGestures(pan, tap);

  const step = (by: number) => {
    const to = Math.min(last, Math.max(0, front + by));
    if (to !== front) move(to, TAPPED);
  };
  const act = ({ nativeEvent }: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === 'activate') onOpen();
    else step(nativeEvent.actionName === 'increment' ? 1 : -1);
  };
  const { name, holds, size, last: when } = people[front] ?? people[last];

  const choose = (i: number) => {
    Haptics.selectionAsync();
    p.set(i);
    onChoose(i);
  };

  const grows = wallGrows(people.length) * k;
  const row = useAnimatedStyle(() => ({ opacity: light.get(), transform: [{ translateY: grows * open.get() }] }));

  return (
    <>
      <LineCanvas fit={fit.fit} width={width} line={people.map((one) => one.stance)} front={front} p={p} open={open} light={light} />
      <GestureDetector gesture={gestures}>
        <View
          accessible={!wall}
          accessibilityRole={wall ? undefined : 'adjustable'}
          accessibilityLabel={wall ? undefined : 'Templates'}
          accessibilityValue={wall ? undefined : { text: [name, firstNames(holds), size, when].filter(Boolean).join(', ') }}
          accessibilityActions={wall ? undefined : [{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
          onAccessibilityAction={act}
          style={[styles.surface, { top, height: fit.names + NAME - top + (tiled ? grows : 0) }]}>
          <Animated.View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[styles.names, { top: fit.names - top }, row]}>
            <Names
              people={people}
              p={p}
              starts={starts}
              widest={width - EDGE - FADE}
              onLaidOut={(widths) => setNames({ of: written, starts: startsOf(widths) })}
            />
            <View
              style={[
                styles.edge,
                { experimental_backgroundImage: `linear-gradient(90deg, ${paper.page}00, ${paper.page})` },
              ]}
            />
          </Animated.View>
          {tiled && <Tiles people={people} open={open} fit={fit} top={top} onChoose={choose} />}
        </View>
      </GestureDetector>
    </>
  );
}

type NamesProps = {
  people: Person[];
  p: SharedValue<number>;
  /** Empty until they've been laid out. */
  starts: number[];
  widest: number;
  onLaidOut: (widths: number[]) => void;
};

/** Their names in a row, moving with them: the one in front is at its start. */
function Names({ people, p, starts, widest, onLaidOut }: NamesProps) {
  const row = useRef<ComponentRef<typeof View>>(null);
  const ready = starts.length === people.length;
  const measured = useEffectEvent(() => {
    const all = [...(row.current?.children ?? [])];
    onLaidOut(all.map((name) => name.getBoundingClientRect().width));
  });
  useLayoutEffect(() => {
    if (!ready) measured();
  }, [ready]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: ready ? namesAt(p.get(), starts) : 0 }] }));
  return (
    <Animated.View ref={row} style={[styles.row, !ready && styles.unseen, move]}>
      {people.map((one, i) => (
        <Name key={keyOf(one)} name={one.name} i={i} p={p} widest={widest} />
      ))}
    </Animated.View>
  );
}

function Name({ name, i, p, widest }: { name: string; i: number; p: SharedValue<number>; widest: number }) {
  const paper = usePaper();
  const seen = useAnimatedStyle(() => ({ opacity: nameSeen(i, p.get()) }));
  return (
    <Animated.View style={seen}>
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
        style={[styles.name, { color: paper.ink, maxWidth: widest }]}>
        {name}
      </Text>
    </Animated.View>
  );
}

type TilesProps = { people: Person[]; open: SharedValue<number>; fit: LineFit; top: number; onChoose: (i: number) => void };

/** What's written under everyone once they're all in sight; and past the first two rows, them too. */
function Tiles({ people, open, fit, top, onChoose }: TilesProps) {
  const paper = usePaper();
  const { k, x, y } = fit.fit;
  const come = useAnimatedStyle(() => ({ opacity: Math.max(0, 2 * open.get() - 1) }));
  const wide = 117 * k;
  const picture = BOX.width * WALL_SCALE * k;
  const tall = BOX.height * WALL_SCALE * k;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.over, come]}>
      {people.map((one, i) => {
        const at = wallAt(i);
        return (
          <Pressable
            key={keyOf(one)}
            accessibilityRole="button"
            accessibilityLabel={[one.name, one.last].filter(Boolean).join(', ')}
            onPress={() => onChoose(i)}
            style={({ pressed }) => [
              styles.tile,
              { left: x + at.x * k - wide / 2, top: y + at.y * k - tall / 2 - top, width: wide, height: 178 * k },
              pressed && styles.pressed,
            ]}>
            {i >= ON_WALL && (
              <PrintView
                print={{ of: 'line', pose: one.stance.pose, glow: one.stance.glow }}
                width={picture}
                style={{ position: 'absolute', left: (wide - picture) / 2, top: 0 }}
              />
            )}
            <View style={{ marginTop: tall / 2 + 66 * k }}>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[words.small, words.strong, styles.under, { color: paper.ink }]}>
                {one.name}
              </Text>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.when, styles.under, { color: paper.dim }]}>
                {one.last ?? ' '}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  surface: { position: 'absolute', left: 0, right: 0 },
  names: { position: 'absolute', left: 0, right: 0, height: NAME, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: NAME_GAP, paddingLeft: EDGE },
  unseen: { opacity: 0 },
  // A little wider than its letters: Android cuts off what leans out of a tight line.
  name: { fontSize: 44, lineHeight: NAME, fontWeight: '700', letterSpacing: -1.58, paddingRight: 2 },
  edge: { position: 'absolute', top: 0, right: 0, bottom: 0, width: FADE },
  over: { pointerEvents: 'box-none' },
  tile: { position: 'absolute' },
  pressed: { opacity: 0.55 },
  under: { textAlign: 'center' },
  when: { fontSize: 13, lineHeight: 17, fontVariant: ['tabular-nums'] },
});
