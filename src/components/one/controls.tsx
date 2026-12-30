import { useEffect, useEffectEvent, useLayoutEffect, useRef, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';
import { useSlip } from '@/lib/use-slip';

import { usePaper } from './paper';

/** The same thing with a new figure changes at once; another `kind` of thing dissolves in over it. */
export function Swap({ kind, style, children }: { kind: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <View style={[styles.through, style]}>
      <Animated.View key={kind} entering={fadeIn(170).delay(40)} exiting={fadeOut(95)} style={[styles.layer, styles.through]}>
        {children}
      </Animated.View>
    </View>
  );
}

/** How long a hold takes to count as one, and how fast it then goes. */
const HELD = 420;
const AGAIN = 110;

/** Runs `step` for a tap, and over and over while held. */
export function useRepeat(step: () => void) {
  const again = useRef<ReturnType<typeof setInterval>>(undefined);
  const latest = useEffectEvent(step);
  const holding = useRef(false);
  const stop = () => {
    holding.current = false;
    clearInterval(again.current);
  };
  useEffect(() => () => clearInterval(again.current), []);
  // An effect event can only be called from one, so the timer is told what to do each time.
  const start = useRef<() => void>(undefined);
  useEffect(() => {
    start.current = () => {
      holding.current = true;
      latest();
      again.current = setInterval(() => latest(), AGAIN);
    };
  }, []);
  return {
    onPress: step,
    delayLongPress: HELD,
    onLongPress: () => start.current?.(),
    onPressOut: stop,
  };
}

/** A tap this soon after a button has come to do something else was on its way to what it did before. */
const TURNED = 300;

/**
 * Whether a tap was meant for what the button did till just now: a rest runs out under the finger that would skip it.
 * The rest of a run of taps, or of a hold, was meant for that too.
 */
function useTurned(what: string): () => boolean {
  const since = useRef(0);
  useLayoutEffect(() => {
    since.current = Date.now();
  }, [what]);
  return () => {
    const now = Date.now();
    if (now - since.current >= TURNED) return false;
    since.current = now;
    return true;
  };
}

type StepProps = {
  /** What it does, said aloud: "One rep less". */
  label: string;
  onStep: () => void;
} & ({ icon: IconName; title?: undefined; of?: undefined } | { title: string; of?: string; icon?: undefined });

/** − or +, or by how much, either side of what it changes: `of` what, where that isn't beside it. */
export function StepButton({ label, onStep, icon, title, of }: StepProps) {
  const paper = usePaper();
  const pressed = useSharedValue(0);
  const turned = useTurned(of === undefined ? (title ?? 'icon') : 'set');
  const repeat = useRepeat(() => {
    if (!turned()) onStep();
  });
  const lit = useAnimatedStyle(() => ({ opacity: pressed.get() }));
  return (
    <PressScale
      accessibilityLabel={label}
      scale={0.94}
      pressed={pressed}
      {...repeat}
      style={[styles.step, { backgroundColor: paper.quiet }]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.lit, { backgroundColor: paper.press }, lit]} />
      <Swap kind={title === undefined ? 'icon' : title + (of ?? '')} style={[StyleSheet.absoluteFill, styles.said]}>
        {title !== undefined ? (
          <>
            <Text allowFontScaling={false} style={[styles.stepTitle, of !== undefined && styles.stepOver, { color: paper.ink }]}>
              {title}
            </Text>
            {of !== undefined && (
              <Text allowFontScaling={false} style={[styles.stepOf, { color: paper.dim }]}>
                {of}
              </Text>
            )}
          </>
        ) : (
          <Icon {...icon} size={24} weight="medium" color={paper.ink} />
        )}
      </Swap>
    </PressScale>
  );
}

type GoProps = {
  title: string;
  /** What it's about, said more quietly after the title: "80 kg × 8". */
  detail?: string;
  /** A small line over the title: which exercise it's for, when another is being looked at. */
  above?: string;
  /** Another kind dissolves in over the one before. */
  kind: string;
  /** While resting, when the thing to do is wait. */
  hushed?: boolean;
  /** Something has to come first: it lights up once that's there. */
  disabled?: boolean;
  /** It's at it, and can't be pressed again till it's done. */
  busy?: boolean;
  /** Its light on the page is drawn apart from it, where it changes its width: that would be drawn anew each frame. */
  bare?: boolean;
  onPress: () => void;
};

/** The one main button. */
export function GoButton({ title, detail, above, kind, hushed: waits = false, disabled = false, busy = false, bare = false, onPress }: GoProps) {
  const paper = usePaper();
  const hushed = waits || disabled;
  const lit = useSharedValue(hushed ? 0 : 1);
  useEffect(() => {
    lit.set(withTiming(hushed ? 0 : 1, { duration: 360, reduceMotion: ReduceMotion.Never }));
  }, [hushed, lit]);
  const light = useAnimatedStyle(() => ({ opacity: lit.get() }));
  // A second tap would skip the rest the first has just started.
  const press = useSlip(onPress);
  const turned = useTurned(kind);
  return (
    <PressScale
      scale={0.975}
      disabled={disabled || busy}
      accessibilityState={{ disabled, busy }}
      onPress={() => {
        if (!turned()) press();
      }}
      accessibilityLabel={[above, title, detail].filter(Boolean).join(', ')}
      style={styles.go}>
      {/* On a sheet the page's own would hardly show. */}
      <View style={[StyleSheet.absoluteFill, styles.face, { backgroundColor: disabled ? paper.quiet : paper.hush }]} />
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.face,
          { experimental_backgroundImage: paper.go, boxShadow: bare ? undefined : paper.goGlow },
          light,
        ]}
      />
      <Swap kind={busy ? 'busy' : kind} style={StyleSheet.absoluteFill}>
        {busy ? (
          <ActivityIndicator color={hushed ? paper.ink : paper.goInk} />
        ) : (
          <>
            {above !== undefined && (
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1}
                style={[styles.goAbove, { color: hushed ? paper.dim : paper.goDim }]}>
                {above}
              </Text>
            )}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              maxFontSizeMultiplier={above === undefined ? MAX_TEXT_SCALE : 1}
              style={[styles.goTitle, above !== undefined && styles.goUnder, { color: disabled ? paper.faint : hushed ? paper.ink : paper.goInk }]}>
              {title}
              {detail && <Text style={[styles.goDetail, { color: hushed ? paper.dim : paper.goDim }]}>{`  ${detail}`}</Text>}
            </Text>
          </>
        )}
      </Swap>
    </PressScale>
  );
}

export const GO = 64;

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  // A finger goes through where there's nothing: a line's box is higher than its text.
  through: { pointerEvents: 'box-none' },
  step: { width: 64, height: 64, borderRadius: 32 },
  lit: { borderRadius: 32 },
  // A tap that lands on what's on its way out would be lost.
  said: { pointerEvents: 'none' },
  stepTitle: { fontSize: 19, fontWeight: '600', letterSpacing: -0.2 },
  stepOver: { lineHeight: 22 },
  stepOf: { fontSize: 13, lineHeight: 15, fontWeight: '500' },
  go: { height: GO },
  face: { borderRadius: GO / 2, borderCurve: 'continuous' },
  goTitle: { fontSize: 21, fontWeight: '700', letterSpacing: -0.3, paddingHorizontal: 20 },
  goAbove: { fontSize: 13, lineHeight: 17, fontWeight: '500', letterSpacing: -0.1, paddingHorizontal: 24 },
  goUnder: { fontSize: 19, lineHeight: 23 },
  goDetail: { fontWeight: '500', fontVariant: ['tabular-nums'] },
});
