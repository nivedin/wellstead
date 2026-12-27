import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { GLIDE, restAt, snapped } from '@/lib/onboarding/plinth';

/** How far a finger goes before it's turning it, and how far the other way before it's not. */
const ALONG: [number, number] = [-4, 4];
const ACROSS: [number, number] = [-30, 30];
/** On a page that scrolls, a finger on its way up or down has less to go before it's not. */
const SCROLLS: [number, number] = [-9, 9];
/** The least time between two steps felt: a flick passes far more than a hand can tell apart. */
const FELT = 40;
/** A flick has all but stopped after so many times the time it slows by. */
const SPENT = 5;
/** As a thing slows that's left to turn. */
const running = Easing.bezierFn(0.16, 0.84, 0.32, 1);
const settling = { duration: 180, easing: Easing.bezier(0.23, 1, 0.32, 1) };

export type Turned = {
  /** Under the mark, between steps while it moves. */
  at: SharedValue<number>;
  /** The step it's on: the answer. */
  on: SharedValue<number>;
  /** A hand is on it, or it still runs on from one. */
  held: SharedValue<boolean>;
  /** Which way its number rolls at the next change: 0 while it's turned by hand. */
  by: SharedValue<number>;
};

/** Something to turn, from `start`. */
export function useTurned(start: number): Turned {
  const at = useSharedValue(start);
  const on = useSharedValue(start);
  const held = useSharedValue(false);
  const by = useSharedValue(0);
  return { at, on, held, by };
}

/** The steps there are, and the first and last of them. */
export type Steps = { step: number; least: number; most: number };

/** The step it's on, for words that say it as it turns. `now` is where it stands at first. */
export function useStep({ on }: Turned, now: number): number {
  const [step, setStep] = useState(now);
  useAnimatedReaction(
    () => on.get(),
    (is, was) => {
      if (is !== was) scheduleOnRN(setStep, is);
    },
  );
  return step;
}

/** Puts it on `to` at once. */
export function put({ at, on, held, by }: Turned, to: number) {
  held.set(false);
  by.set(0);
  on.set(to);
  at.set(to);
}

/** One step up or down, by a button. Returns where it is now. */
export const nudge = (turned: Turned, way: 1 | -1, steps: Steps): number =>
  roll(turned, snapped(turned.on.get() + way * steps.step, steps.step, steps), way);

/** On to `to`, up or down from where it is: its number rolls. */
export function roll({ at, on, held, by }: Turned, to: number, way: 1 | -1): number {
  if (to === on.get()) return to;
  Haptics.selectionAsync();
  held.set(false);
  by.set(way);
  on.set(to);
  at.set(withTiming(to, settling));
  return to;
}

type Props = {
  turned: Turned;
  steps: Steps;
  /** How much goes by for each point the finger moves, and whether it moves up for more rather than left. */
  per: number;
  upright?: boolean;
  /** It's on a page that scrolls. */
  scrolls?: boolean;
  /** Points of the screen to one of the stage's. */
  scale: number;
  /** For a screen reader: what it sets, what it's at, and by how much a swipe changes it. */
  label: string;
  value: string;
  onAdjust: (way: 1 | -1) => void;
  /** Types it instead, where it can be. */
  onType?: () => void;
  /** A hand has started to turn it. */
  onTurn: () => void;
  /** It came to rest on this. */
  onRest: (value: number) => void;
  top: number;
  bottom: number;
  /** What's to be touched in it. */
  children?: ReactNode;
};

/** Where a finger turns the plinth, or stretches who's on it: it follows, runs on when flicked, and clicks in the hand. */
export function Turn({ turned, steps, per, upright = false, scrolls = false, scale, label, value, onAdjust, onType, onTurn, onRest, top, bottom, children }: Props) {
  const { at, on, held, by } = turned;
  const { step, least, most } = steps;
  const still = useReducedMotion();
  const from = useSharedValue(0);
  const turning = useSharedValue(false);
  const felt = useSharedValue(0);
  const ends = { least, most };
  const click = () => Haptics.selectionAsync();

  // The step it's on follows it, and each is felt.
  useAnimatedReaction(
    () => (held.get() ? snapped(at.get(), step, ends) : null),
    (now) => {
      if (now === null || now === on.get()) return;
      on.set(now);
      const time = Date.now();
      if (time - felt.get() < FELT) return;
      felt.set(time);
      scheduleOnRN(click);
    },
  );

  const rest = (to: number) => {
    'worklet';
    held.set(false);
    on.set(to);
    scheduleOnRN(onRest, to);
  };

  const pan = usePanGesture({
    activeOffsetX: upright ? undefined : ALONG,
    activeOffsetY: upright ? ALONG : undefined,
    failOffsetX: upright ? ACROSS : undefined,
    failOffsetY: upright ? undefined : scrolls ? SCROLLS : ACROSS,
    onBegin: () => {
      'worklet';
      // A touch stops it where it is.
      cancelAnimation(at);
      from.set(at.get());
      turning.set(false);
    },
    onActivate: () => {
      'worklet';
      turning.set(true);
      held.set(true);
      by.set(0);
      scheduleOnRN(onTurn);
    },
    onUpdate: (e) => {
      'worklet';
      const moved = -(upright ? e.translationY : e.translationX) / scale;
      at.set(Math.min(most, Math.max(least, from.get() + moved * per)));
    },
    onDeactivate: (e) => {
      'worklet';
      const speed = (-(upright ? 0 : e.velocityX) / scale) * per;
      const to = still ? snapped(at.get(), step, ends) : restAt(at.get(), speed, step, ends);
      const far = Math.abs(to - at.get()) / per;
      at.set(withTiming(to, far < 12 ? settling : { duration: GLIDE * SPENT, easing: running }, (finished) => finished && rest(to)));
    },
    onFinalize: () => {
      'worklet';
      if (turning.get()) return;
      // Only stopped, not turned.
      const to = snapped(at.get(), step, ends);
      if (at.get() !== to) at.set(withTiming(to, settling));
      if (held.get()) rest(to);
    },
  });

  // Gone while it runs on: it has its answer all the same.
  useEffect(
    () => () => {
      cancelAnimation(at);
      held.set(false);
    },
    [at, held],
  );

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
        style={[styles.area, { top, bottom }]}>
        {children}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ area: { position: 'absolute', left: 0, right: 0 } });
