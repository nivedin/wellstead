import { Canvas, Group, LinearGradient, Path, Skia } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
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
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Away, glide, GlidePage, Glides, useLanded, type Carry } from '@/components/glide/glide';
import { BAR, GAP, NAME, titled } from '@/components/glide/to-workout';
import { Icon } from '@/components/icon';
import { GO, GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { type } from '@/components/one/pictures';
import { fadeTo } from '@/components/one/scene';
import { Body, CAP, isShown, lightOn, middleOf } from '@/components/tabs/close-up';
import { bearing } from '@/components/tabs/lettering';
import { EDGE, RoundButton } from '@/components/tabs/parts';
import { seen } from '@/components/tabs/seen';
import { Lift, Line } from '@/components/tabs/today-hero';
import { useAccent } from '@/constants/theme';
import type { Unit } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { getLastTemplateSeconds, type WorkoutDetail } from '@/db/workouts';
import { glided } from '@/lib/glide';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { withoutEquipment } from '@/lib/labels';
import type { FirstSet } from '@/lib/one/first-set';
import { logTitle } from '@/lib/one/words';
import type { Suggestion } from '@/lib/progression';
import { formatSetWithUnit } from '@/lib/set-format';
import { BEAT, BEATS, flareAt, LEAVES } from '@/lib/start/beats';
import { fitToday, lettersFoot } from '@/lib/tabs/fit';
import { frameOf } from '@/lib/table/place';
import { litOf } from '@/lib/tabs/near';
import { plannedWork, workoutSize } from '@/lib/today';
import { useBack } from '@/lib/use-back';
import { tabBar } from '@/lib/window-insets';

/** How large a number is on the stage, how far up it comes, and leaves; and how long it takes, in seconds. */
const NUMBER = 269.7;
const BY = 46;
const SECS = { moves: 0.34, comes: 0.24, goes: 0.15 };
/** The page under it is made this far into the first beat: nothing moves then till the next. */
const UNDER = 560;
/** The body comes this much nearer as it begins. */
const NEARER = { by: 0.05, secs: 0.6 };
/** Warm-up sets are waited for no longer than this. */
const WARMS = 600;

type Props = {
  /** The workout, once it's been read, and what to try of each exercise. */
  workout: WorkoutDetail | null;
  targets: Map<string, Suggestion | null> | undefined;
  /** What it counts down to; undefined until it's been read. */
  first: FirstSet | undefined;
  unit: Unit;
  /** It's all there, and still for a moment: the page under it can be made. */
  onBegin: () => void;
  /** Puts the warm-up sets in, for the first of them to come up. */
  onWarmUp: () => Promise<unknown>;
  /** The way out: it isn't started after all. */
  onStop: () => Promise<unknown>;
  /** Its page can take its place. */
  onDone: () => void;
};

/**
 * Three seconds before a workout, over its page: Today's first screen with the name gone up to be the title, a number
 * where it stood, and the muscles it's for flaring at each.
 */
export function Count({ workout, targets, first, unit, onBegin, onWarmUp, onStop, onDone }: Props) {
  const seconds = useQuery(
    (db) => (workout?.template_id ? getLastTemplateSeconds(db, workout.template_id) : Promise.resolve(null)),
    [workout?.template_id],
  );
  const paper = usePaper();
  const ready = !!workout && !!first && !!targets && seconds !== undefined;
  return (
    <GlidePage name="count" own ready={ready} accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: paper.page }]}>
      {ready && <Counting {...{ workout, targets, first, unit, seconds, onBegin, onWarmUp, onStop, onDone }} />}
    </GlidePage>
  );
}

type CountingProps = Omit<Props, 'workout' | 'first' | 'targets'> & {
  workout: WorkoutDetail;
  targets: Map<string, Suggestion | null>;
  first: FirstSet;
  /** How long it took last time. */
  seconds: number | null;
};

function Counting({ workout, targets, first, unit, seconds, onBegin, onWarmUp, onStop, onDone }: CountingProps) {
  const paper = usePaper();
  const accent = useAccent();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const { width, height, fontScale } = useWindowDimensions();
  const { dark } = paper;
  const { exercise } = first.now.entry;
  const text = Math.min(MAX_TEXT_SCALE, fontScale);

  // ---- The count
  const clock = useSharedValue(0);
  /** What's on it goes with whatever ends it sooner. */
  const left = useSharedValue(0);
  const over = useRef(false);
  const landed = useLanded();
  /** Ends it, whichever way: only the first of them counts, and none while it's still coming, as nothing can be left till it's there. */
  const ends = () => {
    if (over.current || !landed) return false;
    over.current = true;
    return true;
  };
  /** Goes on to another page, or back. When that can't be, it's still here, and can be left again. */
  const leave = ({ change, ...how }: Omit<Parameters<typeof glide>[0], 'from'>) =>
    glide({
      ...how,
      from: 'count',
      change: async () => {
        try {
          return await change();
        } catch (error) {
          over.current = false;
          throw error;
        }
      },
    });
  const stops = () => {
    cancelAnimation(clock);
    left.set(withTiming(1, { duration: 150, reduceMotion: ReduceMotion.Never }));
  };
  const tick = (left: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    AccessibilityInfo.announceForAccessibility(String(left));
  };
  const goOn = (change: () => unknown, more: Carry = { value: true }) => {
    // Skipped at once, the page may not be there yet.
    onBegin();
    leave({
      to: 'workout',
      carry: { out: true, name: true, body: true, lift: true, go: true, round: true, ...more },
      change,
    });
  };
  const says = () => AccessibilityInfo.announceForAccessibility(`${withoutEquipment(exercise.name)}. ${first.spoken}`);
  const reached = useEffectEvent(() => {
    if (!ends()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    goOn(onDone);
    says();
  });
  const beat = useEffectEvent((n: number) => {
    if (n < BEATS) tick(BEATS - n);
    else reached();
  });
  const make = useEffectEvent(() => {
    if (!over.current) onBegin();
  });
  const told = useRef((n: number) => {});
  useEffect(() => {
    told.current = (n) => beat(n);
  }, []);
  const tell = (n: number) => told.current(n);
  useAnimatedReaction(
    () => Math.min(BEATS, Math.floor(clock.get() / BEAT)),
    (n, was) => {
      if (was !== null && n > was) scheduleOnRN(tell, n);
    },
  );
  useEffect(() => {
    if (!landed) return;
    told.current(0);
    const making = setTimeout(() => make(), UNDER);
    const long = BEATS * BEAT + LEAVES;
    clock.set(withTiming(long, { duration: long, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    return () => clearTimeout(making);
  }, [landed, clock]);

  const skip = () => {
    if (!ends()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    stops();
    goOn(onDone);
    says();
  };
  const warmups = first.warmups.map((_, i) => ({ id: String(i), tag: 'warmup' as const }));
  const warm = workout.exercises.some(({ id, sets }) => id === first.now.entry.id && sets.some((s) => s.tag === 'warmup'));
  const warmed = useRef<() => void>(undefined);
  useEffect(() => {
    if (warm) warmed.current?.();
  }, [warm]);
  const warmUp = () => {
    if (!ends()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    stops();
    // Its page comes once they're on it.
    const there = new Promise<void>((done) => {
      warmed.current = done;
      setTimeout(done, WARMS);
    });
    const put = onWarmUp();
    const title = logTitle(warmups, warmups[0]);
    goOn(
      async () => {
        await Promise.all([put, there]);
        onDone();
      },
      { go: { look: { of: 'button', props: { kind: title, title, onPress: () => {} } } } },
    );
  };
  const stop = () => {
    if (!ends()) return;
    stops();
    leave({
      to: 'back',
      carry: { name: true, body: true, lift: true, value: true, size: true, go: true, round: true },
      change: onStop,
    });
  };
  useBack(stop);

  // ---- What's drawn, where Today has it
  const exercises = workout.exercises.map((entry) => ({ ...entry.exercise, sets: entry.sets.filter((set) => set.tag !== 'warmup').length }));
  const lit = litOf({ state: 'ready', name: workout.name, worked: plannedWork(exercises), exercises });
  const target = targets.get(exercise.id);
  const value = target ? formatSetWithUnit(target, exercise.kind, exercise.unit ?? unit) : first.text;
  const size = workoutSize(exercises.length, exercises.reduce((sum, { sets }) => sum + sets, 0), seconds);
  const today = fitToday(width, height - tabBar(insets.bottom), insets.top);
  const { fit } = today;
  const foot = lettersFoot(today, 2, text);

  const flare = useDerivedValue(() => (still ? 0 : flareAt(clock.get()) * (1 - left.get())));
  const zoom = useDerivedValue(() => (still ? 1 : 1 + NEARER.by * glided(clock.get(), NEARER.secs)));
  const [there] = useState(() => isShown(lit.near, dark));
  const light = useSharedValue(there ? 1 : 0);
  const middle = middleOf(lit.near, dark, fit);
  const near = useAnimatedStyle(() => ({ ...seen(light.get()), transform: [{ scale: zoom.get() }] }));
  const canWarmUp = warmups.length > 0;
  const go = height - frameOf({ width, height, top: insets.top, bottom: insets.bottom }).go - GO;

  return (
    <>
      <Glides as="body" look={{ of: 'body', lit, dark, accent, fit, flare, zoom }} style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: [middle.x, middle.y, 0] }, near]}>
          <Body {...{ lit, dark, accent, fit, flare }} onReady={() => light.set(fadeTo(1, { wait: 0, ms: 320 }))} />
        </Animated.View>
      </Glides>
      <Numbers {...{ clock, left, foot, width, dark }} size={NUMBER * fit.k} />
      <Pressable accessible={false} importantForAccessibility="no" onPress={skip} style={[styles.page, { top: insets.top + 49, bottom: go + GO }]} />

      <Away by={0} fades pointerEvents="box-none" style={[styles.head, { top: insets.top + 1 }]}>
        <Glides as="out">
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={stop} style={({ pressed }) => [styles.out, { opacity: pressed ? 0.5 : 1 }]}>
            <Icon ios="chevron.down" android="keyboard_arrow_down" size={process.env.EXPO_OS === 'android' ? 28 : 21} weight="semibold" color={paper.ink} />
          </Pressable>
        </Glides>
        <Glides as="name" style={styles.name}>
          {titled(workout.name, paper.ink)}
        </Glides>
      </Away>

      <Away by={22} fades pointerEvents="none" style={[styles.said, { bottom: height - today.foot }]}>
        <Lift name={withoutEquipment(exercise.name)} value={value} />
        {size && <Line as="size">{size}</Line>}
      </Away>

      <Away by={22} fades style={[styles.foot, { bottom: go }]}>
        <Glides as="go" style={styles.main}>
          {canWarmUp ? <GoButton kind="warm" title="Warm Up" onPress={warmUp} /> : <GoButton kind="skip" title="Skip" onPress={skip} />}
        </Glides>
        {canWarmUp && (
          <Glides as="round">
            <RoundButton icon={{ ios: 'forward.end.fill', android: 'skip_next' }} filled label="Skip" onPress={skip} />
          </Glides>
        )}
      </Away>
    </>
  );
}

type NumbersProps = { clock: SharedValue<number>; left: SharedValue<number>; size: number; foot: number; width: number; dark: boolean };

/** The number, where the name stood in its light. Each comes up from under it, and leaves over it. */
function Numbers({ clock, left, size, foot, width, dark }: NumbersProps) {
  const top = Math.floor(foot - CAP * size - BY - 8);
  const at = foot - top;
  const light = lightOn('name', dark, at - CAP * size, at, width);
  return (
    <Canvas pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no" style={[styles.page, { top, height: Math.ceil(at + BY + 8) }]}>
      {Array.from({ length: BEATS }, (_, i) => (
        <Digit key={i} text={String(BEATS - i)} from={i * BEAT} {...{ clock, left, size, light }} y={at} />
      ))}
    </Canvas>
  );
}

type DigitProps = Pick<NumbersProps, 'clock' | 'left' | 'size'> & {
  text: string;
  /** When its beat starts. */
  from: number;
  y: number;
  light: ReturnType<typeof lightOn>;
};

function Digit({ text, from, clock, left, size, y, light }: DigitProps) {
  const still = useReducedMotion();
  const font = type.figures;
  const [shape] = useState(() => Skia.Path.MakeFromText(text, 0, 0, font));
  const scale = size / font.getSize();
  const x = EDGE - bearing(text) * size;
  const place = useDerivedValue(() => {
    const since = clock.get() - from;
    const by = still ? 0 : 1 - glided(since, SECS.moves) - Math.max(glided(since - BEAT, SECS.moves), left.get());
    return [{ translateX: x }, { translateY: y + BY * by }, { scale }];
  });
  const shows = useDerivedValue(() => {
    const since = clock.get() - from;
    return glided(since, SECS.comes) * (1 - glided(since - BEAT, SECS.goes)) * (1 - left.get());
  });
  if (!shape) return null;
  // Its light lies across the page, wherever it's come to.
  const on = (p: { x: number; y: number }) => ({ x: (p.x - x) / scale, y: (p.y - y) / scale });
  return (
    <Group transform={place} opacity={shows}>
      <Path path={shape}>
        <LinearGradient start={on(light.start)} end={on(light.end)} colors={light.colors} />
      </Path>
    </Group>
  );
}

const styles = StyleSheet.create({
  page: { position: 'absolute', left: 0, right: 0 },
  head: { position: 'absolute', left: NAME - 44, right: EDGE, height: BAR, flexDirection: 'row', alignItems: 'center' },
  out: { width: 44, height: BAR, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1 },
  said: { position: 'absolute', left: EDGE, right: EDGE },
  foot: { position: 'absolute', left: EDGE, right: EDGE, flexDirection: 'row', gap: GAP },
  main: { flex: 1 },
});
