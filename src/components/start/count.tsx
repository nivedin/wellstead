import { createPicture, ImageShader, Picture as Drawing, Rect, Shader } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Other } from '@/components/onboarding/controls';
import { make, TINT, tintOf } from '@/components/one/body';
import { GO, GoButton } from '@/components/one/controls';
import { Head, HEAD } from '@/components/one/head';
import { drawMoving, inkOf, type Moving, type Said } from '@/components/one/number';
import { pageOf } from '@/components/one/page';
import { usePaper } from '@/components/one/paper';
import { type } from '@/components/one/pictures';
import { fadeTo, Sheet } from '@/components/one/scene';
import { covers, COVERS, seen } from '@/components/tabs/today-stage';
import { useAccent, useColors } from '@/constants/theme';
import type { Exercise, Unit } from '@/db/types';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { withoutEquipment } from '@/lib/labels';
import { STAGE } from '@/lib/one/camera';
import { place } from '@/lib/one/figures';
import { said as reads, type Face, type FirstSet } from '@/lib/one/first-set';
import { lookOf } from '@/lib/one/scenes';
import { standOf } from '@/lib/one/shots';

import { STEPS, useLift } from './lift';

/** Three beats, and how much of each the bar moves for: it arrives as the next number does. */
const BEATS = 3;
const BEAT = 1000;
const MOVES = 440;
/** Where the count stands behind the lifter, and how large. */
const COUNT = { foot: 304.5, most: 220 };
/** It counts without its pictures should they take longer than this. */
const LATE = 900;
/** The page under it is made this far into the first beat: it's all there by then, and the bar's still. */
const UNDER = 260;
/** Once the last beat's done, the set's own number is looked at this long before its page comes: a warm-up's is still being made. */
const HOLDS = { count: 340, skip: 0, warm: 600 };
/** The words go first, and then the picture. */
const WORDS = 140;
const LEAVES = { wait: 100, ms: 260 };
/** What covers the set's page goes out over this much, just above its button, whose glow it would cut. */
const MELTS = 18;
/** A second tap this soon after the first is one too many: it would log the set. */
const SLIP = 500;

const ease = Easing.bezier(0.23, 1, 0.32, 1);

/** One picture of the lift turning into the next. */
const lifting = make(`uniform shader was;
uniform shader now;
uniform float turned;${TINT}
half4 main(float2 p) {
  return tinted(mix(was.eval(p), now.eval(p), turned));
}`);

type Props = {
  /** What it counts down to; undefined until it's been read. */
  first: FirstSet | undefined;
  unit: Unit;
  /** It's all there, and still for a moment: the page under it can be made. */
  onBegin: () => void;
  /** Puts the warm-up sets in, for the first of them to come up. */
  onWarmUp: () => Promise<void>;
  /** The way out: it isn't started after all. */
  onStop: () => void;
  /** Gone, with the set's page there. */
  onDone: () => void;
};

/**
 * Three seconds before a workout, over its page: a bar goes from the floor to overhead a third a beat, and the last
 * number is the first set's own, where its page has it.
 */
export function Count({ first, unit, onBegin, onWarmUp, onStop, onDone }: Props) {
  const paper = usePaper();
  const c = useColors();
  const accent = useAccent();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const { dark } = paper;
  const size = useWindowDimensions();
  const frames = useLift(dark);
  const [late, setLate] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const exercise = first?.now.entry.exercise;

  const clock = useSharedValue(0);
  const light = useSharedValue(0);
  const words = useSharedValue(0);
  const cover = useSharedValue(1);

  // ---- The number
  const begins = place(String(BEATS), false, COUNT.most, type.widths);
  const number: Moving = {
    said: useSharedValue<Said>({ was: String(BEATS), is: String(BEATS), by: 0 }),
    roll: useSharedValue(1),
    size: useSharedValue(begins.size),
    x: useSharedValue(begins.x),
    col: useSharedValue(begins.col),
    sure: useSharedValue(1),
    caret: useSharedValue(0),
    open: useSharedValue(0),
  };
  const foot = useSharedValue(COUNT.foot);
  const word = useSharedValue('');
  useAnimatedReaction(
    () => Math.min(BEATS - 1, Math.floor(clock.get() / BEAT)),
    (beat, was) => {
      if (was === null || beat === was) return;
      const is = String(BEATS - beat);
      number.said.set({ was: String(BEATS - was), is, by: still ? 0 : -1 });
      number.roll.set(0);
      number.roll.set(withTiming(1, { duration: 200, easing: Easing.linear }));
      const to = place(is, false, COUNT.most, type.widths);
      number.x.set(withTiming(to.x, { duration: still ? 0 : 200, easing: ease }));
      number.size.set(to.size);
      scheduleOnRN(tick, BEATS - beat);
    },
  );
  function tick(left: number) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    AccessibilityInfo.announceForAccessibility(String(left));
  }
  /** Says what the page under it does, where that has it. */
  const face = ({ figures, word: unit, known }: Face, exercise: Exercise) => {
    const stand = standOf(lookOf(exercise), exercise.name);
    const at = place(figures, false, stand.most, type.widths);
    number.said.set({ was: figures, is: figures, by: 0 });
    number.roll.set(1);
    number.size.set(at.size);
    number.x.set(at.x);
    number.col.set(at.col);
    number.sure.set(known ? 1 : 0.4);
    word.set(unit);
    foot.set(stand.foot);
  };

  // ---- The count
  const over = useRef(false);
  /** Stops it, whichever way it ends: only the first of them counts, and none before there's a set to say. */
  const ends = () => {
    if (over.current || !first) return false;
    over.current = true;
    cancelAnimation(clock);
    return true;
  };
  const arrive = (kind: 'count' | 'skip' | 'warm', first: FirstSet) => {
    // Skipped at once, the page may not be there yet.
    onBegin();
    const wait = HOLDS[kind];
    const { exercise, sets } = first.now.entry;
    face(kind === 'warm' ? reads(exercise, sets, { ...first.warmups[0], seconds: null }, exercise.unit ?? unit).face : first.face, exercise);
    // Pressed, the words go at once; counted down, they stay with the number.
    const gone = kind === 'count' ? wait : 0;
    setTimeout(() => setLeaving(true), gone);
    light.set(1);
    words.set(fadeTo(0, { wait: gone, ms: WORDS }));
    cover.set(fadeTo(0, { wait: wait + LEAVES.wait, ms: LEAVES.ms }, Easing.inOut(Easing.quad)));
    setTimeout(onDone, Math.max(SLIP, wait + LEAVES.wait + LEAVES.ms + 40));
    if (kind !== 'warm') AccessibilityInfo.announceForAccessibility(`${withoutEquipment(exercise.name)}. ${first.spoken}`);
  };
  const reached = useEffectEvent(() => {
    if (!ends() || !first) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    arrive('count', first);
  });
  const starts = useEffectEvent(() => tick(BEATS));
  const under = useEffectEvent(() => {
    if (!over.current) onBegin();
  });
  // The number's there at once, the words when there's something to say, and the lifter with their pictures.
  useEffect(() => {
    light.set(fadeTo(1, { wait: 60, ms: 240 }));
    const timer = setTimeout(() => setLate(true), LATE);
    return () => clearTimeout(timer);
  }, [light]);
  const known = first !== undefined;
  useEffect(() => {
    if (known) words.set(fadeTo(1, { wait: 0, ms: 200 }));
  }, [known, words]);
  const ready = known && (frames !== null || late);
  useEffect(() => {
    if (!ready) return;
    const lands = () => reached();
    starts();
    const making = setTimeout(() => under(), UNDER);
    clock.set(
      withTiming(BEATS * BEAT, { duration: BEATS * BEAT, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (done) => {
        if (done) scheduleOnRN(lands);
      }),
    );
    return () => {
      clearTimeout(making);
      cancelAnimation(clock);
    };
  }, [ready, clock]);

  const skip = () => {
    if (!ends() || !first) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    arrive('skip', first);
  };
  const warmUp = async () => {
    if (!ends() || !first) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await onWarmUp();
    arrive('warm', first);
  };
  const stop = () => {
    if (!ends()) return;
    // Into the dark first, as it came: never this picture over Today's.
    light.set(fadeTo(0, { wait: 0, ms: WORDS }));
    setTimeout(onStop, WORDS);
  };
  const onBack = useEffectEvent(stop);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => back.remove();
  }, []);

  // ---- What's drawn
  const last = Math.max(0, (frames?.length ?? 1) - 1);
  const at = useDerivedValue(() => {
    const beat = Math.floor(clock.get() / BEAT);
    if (still) return Math.min(last, STEPS * beat);
    const t = Math.min(1, Math.max(0, (clock.get() - beat * BEAT - (BEAT - MOVES)) / MOVES));
    const p = STEPS * (beat + (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2));
    // One picture melts into the next where the bar's slow; where it's quick it would be seen twice.
    return Math.min(last, t > 0.25 && t < 0.75 ? Math.round(p) : p);
  });
  const ink = inkOf(dark);
  const drawn = useDerivedValue(() =>
    createPicture((canvas) => drawMoving(canvas, number, foot.get(), word.get(), 1, ink, c.accent)),
  );
  const parts = useAnimatedStyle(() => seen(light.get()));
  const page = useAnimatedStyle(() => covers(cover.get()));
  const said = useAnimatedStyle(() => ({ opacity: light.get() * words.get() }));

  const layout = pageOf(size, insets);
  const { fit } = layout;
  // The set's own button is under these, and there as soon as they've gone; the rest of its page is covered till later.
  const go = size.height - layout.go - GO;
  const melts = go - MELTS;
  const canWarmUp = known && first.warmups.length > 0;

  return (
    <View accessibilityViewIsModal style={StyleSheet.absoluteFill}>
      {/* What's under the buttons till they go. */}
      {!leaving && <View style={[styles.cover, { top: melts, bottom: 0, backgroundColor: paper.page, opacity: COVERS }]} />}
      {/* It fades as one: Android would fade the page and what's on it each on its own, and the number would pale. */}
      <Animated.View needsOffscreenAlphaCompositing pointerEvents="none" style={[StyleSheet.absoluteFill, page]}>
        <View style={[styles.cover, { height: melts, backgroundColor: paper.page }]} />
        <View style={[styles.cover, { top: melts, height: MELTS, experimental_backgroundImage: `linear-gradient(${paper.page}, ${paper.page}00)` }]} />
        <Animated.View style={[StyleSheet.absoluteFill, parts]}>
          <View
            style={[
              styles.cover,
              { height: melts, experimental_backgroundImage: `radial-gradient(76% 46% at 50% 54%, ${dark ? '#1D1618' : '#FFFFFF'}, ${dark ? '#1D1618' : '#FFFFFF'}00)` },
            ]}
          />
          <View
            style={{
              position: 'absolute',
              left: fit.x + 35 * fit.k,
              top: fit.y + 620 * fit.k,
              width: 320 * fit.k,
              height: 64 * fit.k,
              experimental_backgroundImage: dark
                ? 'radial-gradient(closest-side, rgba(255, 240, 244, 0.16), rgba(255, 240, 244, 0.05) 58%, rgba(255, 240, 244, 0))'
                : 'radial-gradient(closest-side, rgba(40, 40, 62, 0.24), rgba(40, 40, 62, 0.08) 55%, rgba(40, 40, 62, 0))',
            }}
          />
          <Sheet fit={fit} top={90} foot={700}>
            <Drawing picture={drawn} />
            {frames !== null && frames.length > 0 && <Lifter {...{ frames, at, accent }} />}
          </Sheet>
        </Animated.View>
      </Animated.View>
      <Pressable accessible={false} importantForAccessibility="no" onPress={skip} style={[styles.cover, { top: layout.head + HEAD, bottom: layout.go + GO }]} />
      {exercise && (
        <Animated.View pointerEvents={leaving ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, said]}>
          <Head top={layout.head} names={[withoutEquipment(exercise.name)]} on={0} out="Cancel" onMinimize={stop} />
          {first.text !== null && (
            <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.info, { top: layout.info, color: paper.dim }]}>
              First set {first.text}
            </Text>
          )}
          <View style={[styles.foot, { bottom: layout.go }]}>
            {canWarmUp && <Other title="Skip" onPress={skip} />}
            <View style={styles.main}>
              {canWarmUp ? <GoButton kind="warm" title="Warm Up" onPress={warmUp} /> : <GoButton kind="skip" title="Skip" onPress={skip} />}
            </View>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

type LifterProps = { frames: NonNullable<ReturnType<typeof useLift>>; at: Readonly<{ get: () => number }>; accent: ReturnType<typeof useAccent> };

/** The lifter as far as they've got, between two of the pictures they were taken at. */
function Lifter({ frames, at, accent }: LifterProps) {
  const tint = tintOf(accent);
  const light = useSharedValue(0);
  useEffect(() => {
    light.set(fadeTo(1, { wait: 0, ms: 200 }));
  }, [light]);
  const uniforms = useDerivedValue(() => ({ ...tint, turned: at.get() % 1 }));
  const was = useDerivedValue(() => frames[Math.floor(at.get())]);
  const now = useDerivedValue(() => frames[Math.min(frames.length - 1, Math.floor(at.get()) + 1)]);
  const [wasImage, nowImage] = [useDerivedValue(() => was.get().image), useDerivedValue(() => now.get().image)];
  const [wasAt, nowAt] = [useDerivedValue(() => was.get().to), useDerivedValue(() => now.get().to)];
  return (
    <Rect x={0} y={200} width={STAGE.width} height={480} opacity={light}>
      <Shader source={lifting} uniforms={uniforms}>
        <ImageShader image={wasImage} rect={wasAt} fit="fill" tx="decal" ty="decal" />
        <ImageShader image={nowImage} rect={nowAt} fit="fill" tx="decal" ty="decal" />
      </Shader>
    </Rect>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', left: 0, right: 0, top: 0 },
  info: { position: 'absolute', left: 20, right: 20, fontSize: 17, letterSpacing: -0.2, lineHeight: 26, textAlign: 'center', fontVariant: ['tabular-nums'] },
  foot: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', gap: 12 },
  main: { flex: 1 },
});
