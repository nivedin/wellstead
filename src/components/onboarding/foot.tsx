import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier, useAnimatedStyle, useReducedMotion, type AnimatedKeyboardInfo } from 'react-native-reanimated';

import { GoButton } from '@/components/one/controls';
import { Night, usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import type { Says } from '@/lib/onboarding/facts';
import { GO, OVER_KEYS, type Page } from '@/lib/onboarding/layout';
import { fadeIn } from '@/lib/motion';

import { TEXT_SCALE } from './leaf';
import { Failed } from './pages/account';

/** How long the button takes to where another page has it. */
const MOVES = 550;
const moves = cubicBezier(0.4, 0, 0.1, 1);
/** How long its light takes to come and go, and to go when the button leaves for good. */
const LIGHTS = 360;
const LEFT = 140;
/** The other button's width, and what's between them. */
const OTHER = 118;
const APART = 10;

export type Home = {
  /** Where Today has it. */
  top: number;
  left: number;
  width: number;
  /** Today's is the dark one, by day. */
  day: boolean;
  /** Today's own is there, over it. */
  handed: boolean;
};

type Props = {
  page: Page;
  /** Where there's something to type. */
  keyboard?: AnimatedKeyboardInfo;
  says: Says;
  /** The last page has it where Today does, by the phone's own light, and hands it over to that. */
  home?: Home | null;
  /** Another's there in its place, which the main button is under. */
  covered?: boolean;
  /** Which of the two is at it: neither can be pressed till that's done. */
  busy: 'main' | 'other' | null;
  failed?: string | null;
  onPress: () => void;
  onOther: () => void;
};

/**
 * The one main button. It never goes: it changes what it says, and moves where a page has something beside it. Where it
 * ends is Today's own, which has it from there.
 */
export function Foot({ page, keyboard, says: { title, detail, quiet = false, other }, home = null, covered = false, busy, failed = null, onPress, onOther }: Props) {
  const still = useReducedMotion();
  // What it said is there till it's gone.
  const [said, setSaid] = useState(other);
  if (other && other !== said) setSaid(other);
  const { foot, go, edge, width } = page;
  // With less motion it's where Today has it at once, and doesn't come down with the keyboard.
  const put = still && home !== null;
  const lift = useAnimatedStyle(() => {
    const keys = put ? 0 : (keyboard?.height.get() ?? 0);
    return { transform: [{ translateY: keys > 0 ? Math.min(0, foot - keys - OVER_KEYS) : 0 }] };
  });
  const left = edge + (other ? OTHER + APART : 0);
  const at = home ?? { left, width: width - edge - left };
  const lit = !quiet && !home && busy !== 'other';
  /** The button leaves its light behind there, so that's out before it's far. */
  const goes = !home ? LIGHTS : still ? 0 : LEFT;
  const button = (night: boolean) => (
    <GoButton
      key={night ? 'night' : 'day'}
      bare
      kind={title}
      title={title}
      detail={detail}
      hushed={quiet}
      busy={busy === 'main'}
      disabled={busy === 'other'}
      onPress={onPress}
    />
  );
  return (
    <Animated.View
      pointerEvents={home ? 'none' : 'box-none'}
      accessibilityElementsHidden={!!home}
      importantForAccessibility={home ? 'no-hide-descendants' : 'auto'}
      style={[StyleSheet.absoluteFill, lift, fade(home?.handed !== true, 200)]}>
      <Light page={page} on={lit && !other} left={edge} goes={goes} />
      <Light page={page} on={lit && !!other} left={edge + OTHER + APART} goes={goes} />
      <View pointerEvents="none" style={[styles.failed, { left: edge, right: edge, bottom: page.height - go + APART }]}>
        <Failed>{failed}</Failed>
      </View>
      <Animated.View
        pointerEvents={other ? 'auto' : 'none'}
        accessibilityElementsHidden={!other}
        importantForAccessibility={other ? 'auto' : 'no-hide-descendants'}
        style={[styles.other, { left: edge, top: go }, fade(!!other, 200)]}>
        <Other title={said ?? ''} busy={busy === 'other'} disabled={busy !== null} onPress={onOther} />
      </Animated.View>
      <Animated.View
        pointerEvents={covered ? 'none' : 'auto'}
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
        style={[
          styles.main,
          { top: go, left: at.left, width: at.width, transform: [{ translateY: home ? home.top - go : 0 }] },
          { transitionProperty: ['left', 'width', 'transform'], transitionDuration: still ? 0 : MOVES, transitionTimingFunction: moves },
        ]}>
        {button(true)}
        {home?.day && (
          // By day it's Today's dark one that's there in the end.
          <Night value={false}>
            <Animated.View entering={fadeIn(MOVES)} style={StyleSheet.absoluteFill}>
              {button(false)}
            </Animated.View>
          </Night>
        )}
      </Animated.View>
    </Animated.View>
  );
}

const fade = (shown: boolean, ms: number) => ({ opacity: shown ? 1 : 0, transitionProperty: 'opacity', transitionDuration: ms }) as const;

/** The button's light on the page. It stays where it is, and only comes and goes: moved, it would be drawn anew in every frame. */
function Light({ page: { go, edge, width }, left, on, goes }: { page: Page; left: number; on: boolean; goes: number }) {
  const paper = usePaper();
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.light, { top: go, left, width: width - edge - left, boxShadow: paper.goGlow }, fade(on, goes)]}
    />
  );
}

/** The other thing to do, beside the main button. */
function Other({ title, busy, disabled, onPress }: { title: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  const paper = usePaper();
  return (
    <PressScale
      disabled={disabled}
      accessibilityLabel={title}
      accessibilityState={{ disabled, busy }}
      onPress={onPress}
      style={[styles.quiet, { backgroundColor: paper.hush, opacity: disabled && !busy ? 0.4 : 1 }]}>
      {busy ? (
        <ActivityIndicator color={paper.ink} />
      ) : (
        <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={TEXT_SCALE} style={[styles.title, { color: paper.ink }]}>
          {title}
        </Text>
      )}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  main: { position: 'absolute', height: GO },
  failed: { position: 'absolute' },
  other: { position: 'absolute', width: OTHER, height: GO },
  light: { position: 'absolute', height: GO, borderRadius: GO / 2 },
  quiet: { height: GO, borderRadius: GO / 2, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  title: { fontSize: 18, lineHeight: 22, fontWeight: '600', letterSpacing: -0.3 },
});
