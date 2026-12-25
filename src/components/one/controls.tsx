import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

import { usePaper } from './paper';

/** The same thing with a new figure changes at once; another `kind` of thing dissolves in over it. */
export function Swap({ kind, style, children }: { kind: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <View style={style}>
      <Animated.View key={kind} entering={fadeIn(170).delay(40)} exiting={fadeOut(95)} style={styles.layer}>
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

type StepProps = {
  /** What it does, said aloud: "One rep less". */
  label: string;
  onStep: () => void;
} & ({ icon: IconName; title?: undefined } | { title: string; icon?: undefined });

/** − or +, or a number of seconds, either side of what it changes. */
export function StepButton({ label, onStep, icon, title }: StepProps) {
  const paper = usePaper();
  const pressed = useSharedValue(0);
  const repeat = useRepeat(onStep);
  const lit = useAnimatedStyle(() => ({ opacity: pressed.get() }));
  return (
    <PressScale
      accessibilityLabel={label}
      scale={0.94}
      pressed={pressed}
      {...repeat}
      style={[styles.step, { backgroundColor: paper.quiet }]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.lit, { backgroundColor: paper.press }, lit]} />
      <Swap kind={title ?? 'icon'} style={StyleSheet.absoluteFill}>
        {title !== undefined ? (
          <Text allowFontScaling={false} style={[styles.stepTitle, { color: paper.ink }]}>
            {title}
          </Text>
        ) : (
          <Icon {...icon} size={24} weight="medium" color={paper.ink} />
        )}
      </Swap>
    </PressScale>
  );
}

/** A second tap this soon is a slip: it would skip the rest the first has just started. */
const SLIP = 500;

type GoProps = {
  title: string;
  /** What it's about, said more quietly after the title: "80 kg × 8". */
  detail?: string;
  /** Another kind dissolves in over the one before. */
  kind: string;
  /** While resting, when the thing to do is wait. */
  hushed?: boolean;
  onPress: () => void;
};

/** The one main button. */
export function GoButton({ title, detail, kind, hushed = false, onPress }: GoProps) {
  const paper = usePaper();
  const lit = useSharedValue(hushed ? 0 : 1);
  useEffect(() => {
    lit.set(withTiming(hushed ? 0 : 1, { duration: 360, reduceMotion: ReduceMotion.Never }));
  }, [hushed, lit]);
  const light = useAnimatedStyle(() => ({ opacity: lit.get() }));
  const pressedAt = useRef(0);
  return (
    <PressScale
      scale={0.975}
      onPress={() => {
        const at = Date.now();
        if (at - pressedAt.current < SLIP) return;
        pressedAt.current = at;
        onPress();
      }}
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      style={styles.go}>
      <View style={[StyleSheet.absoluteFill, styles.face, { backgroundColor: paper.hush }]} />
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.face,
          { experimental_backgroundImage: paper.go, boxShadow: paper.goGlow },
          light,
        ]}
      />
      <Swap kind={kind} style={StyleSheet.absoluteFill}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          style={[styles.goTitle, { color: hushed ? paper.ink : paper.goInk }]}>
          {title}
          {detail && <Text style={[styles.goDetail, { color: paper.goDim }]}>{`  ${detail}`}</Text>}
        </Text>
      </Swap>
    </PressScale>
  );
}

export const GO = 64;

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  step: { width: 64, height: 64, borderRadius: 32 },
  lit: { borderRadius: 32 },
  stepTitle: { fontSize: 19, fontWeight: '600', letterSpacing: -0.2 },
  go: { height: GO },
  face: { borderRadius: GO / 2, borderCurve: 'continuous' },
  goTitle: { fontSize: 21, fontWeight: '700', letterSpacing: -0.3, paddingHorizontal: 20 },
  goDetail: { fontWeight: '500', fontVariant: ['tabular-nums'] },
});
