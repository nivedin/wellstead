import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { TAP } from '@/components/body/body-view';
import { usePaper } from '@/components/one/paper';
import { NEAR, SIDE, type Area } from '@/lib/onboarding/layout';
import { goneTo, leftOf, lightOf, lineOf, nearestOf, restOf, wordAt, type Line } from '@/lib/onboarding/words';

import { TEXT_SCALE } from './leaf';

/** How the line comes to rest. */
const RESTS = { duration: 340, easing: Easing.out(Easing.cubic) };
/** What's under it goes as it leaves, and what's there of the next one comes as it gets there. */
const GOES = { duration: 90 };
const COMES = { wait: 130, duration: 180 };

const tick = () => {
  Haptics.selectionAsync();
};

type Props = {
  area: Area;
  words: readonly string[];
  /** The one that's chosen; and what it's chosen for: another one's is there at once. */
  at: number;
  of: number;
  /** What there is to say of it, on a line of its own. */
  under: string;
  onChoose: (i: number) => void;
};

/** A line of large words with the chosen one at the margin and the next ones beside it. A finger takes it along, and it goes round. */
export function WordLine({ area, words, at, of, under, onChoose }: Props) {
  const paper = usePaper();
  const { left, right, top, foot } = area;

  // How wide each word is: known once they've been laid out, before they're seen.
  const written = [foot - top, ...words].join('\n');
  const [laid, setLaid] = useState<{ of: string; line: Line | null }>({ of: '', line: null });
  const line = laid.of === written ? laid.line : null;
  const wordsRef = useRef<ComponentRef<typeof View>>(null);
  const measured = useEffectEvent(() => {
    const all = [...(wordsRef.current?.children ?? [])];
    setLaid({ of: written, line: lineOf(all.map((word) => word.getBoundingClientRect().width)) });
  });
  useLayoutEffect(() => {
    if (!line) measured();
  }, [line]);

  /** How far the line has gone, and how far it will have once it rests. */
  const gone = useSharedValue(0);
  const rest = useSharedValue(0);
  const told = useSharedValue(1);
  const go = (to: number) => {
    'worklet';
    rest.set(to);
    gone.set(withTiming(to, RESTS));
    told.set(withSequence(withTiming(0, GOES), withDelay(COMES.wait, withTiming(1, COMES))));
  };

  /** Another's chosen without a finger on the line, or by one that has taken it there already. */
  const wasRef = useRef({ line, of });
  const place = useEffectEvent(() => {
    const was = wasRef.current;
    wasRef.current = { line, of };
    if (!line) return;
    const to = goneTo(at, rest.get(), line);
    if (was.line !== line || was.of !== of) {
      rest.set(to);
      gone.set(to);
      told.set(1);
    } else if (Math.abs(to - rest.get()) > 1) go(to);
  });
  useEffect(() => {
    place();
  }, [line, at, of]);

  const choose = (i: number) => {
    if (i !== at) onChoose(i);
  };
  const from = useSharedValue(0);
  const near = useSharedValue(0);
  const pan = usePanGesture({
    enabled: line !== null,
    activeOffsetX: [-5, 5],
    failOffsetY: [-12, 12],
    onActivate: () => {
      'worklet';
      if (!line) return;
      cancelAnimation(gone);
      from.set(gone.get());
      near.set(nearestOf(gone.get(), line));
      told.set(withTiming(0, GOES));
    },
    onUpdate: (e) => {
      'worklet';
      if (!line) return;
      gone.set(from.get() - e.translationX);
      const is = nearestOf(gone.get(), line);
      if (is === near.get()) return;
      near.set(is);
      scheduleOnRN(tick);
    },
    onDeactivate: (e) => {
      'worklet';
      if (!line) return;
      const to = e.canceled ? rest.get() : restOf(nearestOf(rest.get(), line), from.get(), gone.get(), -e.velocityX, line);
      const i = nearestOf(to, line);
      if (i !== near.get()) scheduleOnRN(tick);
      go(to);
      scheduleOnRN(choose, i);
    },
  });
  const tap = useTapGesture({
    enabled: line !== null,
    maxDuration: 600,
    maxDistance: TAP,
    onActivate: (e) => {
      'worklet';
      if (!line) return;
      const touched = wordAt(e.x - SIDE, gone.get(), line);
      if (touched === null) return;
      // The one that's chosen makes way for the next.
      const i = touched === nearestOf(rest.get(), line) ? (touched + 1) % line.starts.length : touched;
      scheduleOnRN(tick);
      go(goneTo(i, gone.get(), line));
      scheduleOnRN(choose, i);
    },
  });
  const gestures = useExclusiveGestures(pan, tap);

  const says = useAnimatedStyle(() => ({ opacity: told.get() }));
  return (
    <>
      <GestureDetector gesture={gestures}>
        <View ref={wordsRef} style={[styles.line, { left, width: right - left, top, height: foot - top }]}>
          {words.map((word, i) => (
            <Word key={word} i={i} gone={gone} line={line}>
              {word}
            </Word>
          ))}
        </View>
      </GestureDetector>
      <Animated.Text
        numberOfLines={1}
        maxFontSizeMultiplier={TEXT_SCALE}
        style={[styles.under, { left: left + SIDE, width: right - left - 2 * SIDE, top: foot - NEAR, color: paper.dim }, says]}>
        {under}
      </Animated.Text>
    </>
  );
}

function Word({ i, gone, line, children }: { i: number; gone: SharedValue<number>; line: Line | null; children: string }) {
  const paper = usePaper();
  const style = useAnimatedStyle(() =>
    line
      ? { opacity: lightOf(i, gone.get(), line), transform: [{ translateX: leftOf(i, gone.get(), line) }] }
      : { opacity: 0, transform: [{ translateX: 0 }] },
  );
  return (
    <Animated.View style={[styles.word, style]}>
      <Text numberOfLines={1} maxFontSizeMultiplier={TEXT_SCALE} style={[styles.name, { color: paper.ink }]}>
        {children}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  line: { position: 'absolute', overflow: 'hidden' },
  word: { position: 'absolute', left: SIDE, top: NEAR },
  name: { fontSize: 40, lineHeight: 46, fontWeight: '700', letterSpacing: -1.2 },
  under: { position: 'absolute', fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
});
