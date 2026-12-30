import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion } from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { seen } from '@/components/tabs/seen';
import type { Page } from '@/lib/onboarding/layout';
import { comes, leaves } from '@/lib/onboarding/run';
import type { Step } from '@/lib/onboarding/steps';

import type { Words } from './use-run';

/** How far a page's words follow the phone's text size: they're large to begin with. */
export const TEXT_SCALE = 1.2;

/** How far they come up into place, and go on up as they leave. */
const COMES = 10;
const LEAVES = 8;

/**
 * How much shows of a page with a canvas on it. Put together unseen it's so faint that it isn't by one shade lighter than the
 * black it's on. iOS leaves it out then, so nothing on it may be redrawn over and over: see `seen`.
 */
const UNSEEN = 0.0019;
export const shows = (there: number) => {
  'worklet';
  return there > 0 ? seen(there) : { opacity: UNSEEN };
};

type Props = {
  step: Step;
  /** They're on it, or on their way to it. */
  here: boolean;
  words: Words;
  /** There's a canvas on it. */
  draws?: boolean;
  children: ReactNode;
};

/** What a page says and what's to be touched on it, there as far as its change is. */
export function Leaf({ step, here, words: { from, to, p, base }, draws = false, children }: Props) {
  const still = useReducedMotion();
  const style = useAnimatedStyle(() => {
    const on = p.get();
    const [came, went] = [to.get() === step, from.get() === step];
    const there = came ? (went ? 1 : comes(on)) : went ? base.get() * leaves(on) : 0;
    const by = still || there === 1 ? 0 : came ? COMES * (1 - there) : went ? -LEAVES * (1 - leaves(on)) : 0;
    return { ...(draws ? shows(there) : { opacity: there }), transform: [{ translateY: by }] };
  });
  return (
    <Animated.View
      pointerEvents={here ? 'box-none' : 'none'}
      accessibilityElementsHidden={!here}
      importantForAccessibility={here ? 'auto' : 'no-hide-descendants'}
      // As one: Android would fade each thing on it on its own.
      needsOffscreenAlphaCompositing
      style={[StyleSheet.absoluteFill, style]}>
      {children}
    </Animated.View>
  );
}

/** The question, on one line however it's set. `room` is what's beside it. */
export function Ask({ page, room = 0, children }: { page: Page; room?: number; children: string }) {
  const paper = usePaper();
  return (
    <Text
      accessibilityRole="header"
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      maxFontSizeMultiplier={TEXT_SCALE}
      style={[styles.ask, { top: page.ask, left: page.side, right: page.side + room, color: paper.ink }]}>
      {children}
    </Text>
  );
}

/** The page's number is drawn: this says it, for who can't see it. */
export function Said({ page, children }: { page: Page; children: string }) {
  if (children === '') return null;
  const { top, size } = page.figure;
  return <View accessible accessibilityLabel={children} style={[styles.said, { top, left: page.side, right: page.side, height: size }]} />;
}

const styles = StyleSheet.create({
  ask: { position: 'absolute', fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.62 },
  said: { position: 'absolute', pointerEvents: 'none' },
});
