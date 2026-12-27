import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { tintOf } from '@/components/one/body';
import { usePaper } from '@/components/one/paper';
import type { Live } from '@/components/one/studio/live';
import { usePage } from '@/components/page/page';
import { PressScale } from '@/components/press-scale';
import { EDGE, RoundButton, words } from '@/components/tabs/parts';
import { PrintView } from '@/components/tabs/print';
import { useAccent, useColors } from '@/constants/theme';
import type { Exercise, Unit } from '@/db/types';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import type { Clip } from '@/lib/motion/clips';
import { loaded } from '@/lib/one/iron';
import { stepAt } from '@/lib/one/live';
import { useTurning } from '@/lib/use-turning';

import { LiveLifter } from './live-lifter';

/** Where the rep isn't played, how long each end of it holds before it fades to the other, in ms. */
const HOLD = 2600;
const FADE = 260;
/** How long a step takes to light, in ms. */
const LIGHTS = 200;

type Props = {
  exercise: Pick<Exercise, 'name' | 'muscle'>;
  clip: Clip;
  /** The three steps of a rep. An exercise of one's own has none. */
  cues: readonly string[] | null;
  /** What's on each side of the bar, where there is one. */
  plates: number[];
  unit: Unit;
  /** How high the picture is. */
  height: number;
};

/** How an exercise is done: our lifter doing a rep of it over and over, seen from any side, and the step they're at lit. */
export function HowTo({ exercise, clip, cues, plates, unit, height }: Props) {
  const { dark } = usePaper();
  const accent = useAccent();
  const still = useReducedMotion();
  const focused = useIsFocused();
  const { scroll } = usePage();
  const [live, setLive] = useState<Live | null>(null);
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);
  /** This phone can't keep up with it. */
  const [tired, setTired] = useState(false);
  const [inSight, setInSight] = useState(true);
  const [paused, setPaused] = useState(false);
  const [slow, setSlow] = useState(false);
  /** Null once a finger has turned it away from every view. */
  const [view, setView] = useState<string | null>(clip.views[0].id);
  const [far, setFar] = useState(false);
  const [faded, setFaded] = useState(false);

  // A hold, such as a plank, has nothing to play.
  const moves = clip.poses.length > 1;
  const plays = moves && !still && !tired && !failed;
  const running = shown && focused && inSight && !paused;
  /** Which step is lit, or all of them. */
  const step = useSharedValue(plays ? 0 : ALL);

  useAnimatedReaction(
    () => scroll.get() < height,
    (now, was) => {
      if (was !== null && now !== was) scheduleOnRN(setInSight, now);
    },
  );

  const onLive = (next: Live | null) => {
    setLive(next);
    if (!next) return setShown(false);
    if (!next.plays()) setTired(true);
    next.setView(view ?? clip.views[0].id, true);
    if (!view) setView(clip.views[0].id);
  };

  // ---- What's asked of it, in this order when there's a new one.
  useEffect(() => {
    live?.setLook({ dark, tint: tintOf(accent) });
  }, [live, dark, accent]);
  useEffect(() => {
    live?.load(loaded(plates, unit), unit);
  }, [live, plates, unit]);
  useEffect(() => {
    live?.setSpeed(slow ? 0.5 : 1);
  }, [live, slow]);
  useEffect(() => {
    if (!live) return;
    live.hold(plays ? null : moves && far ? 1 : 0);
    live.play(plays && running);
  }, [live, plays, moves, running, far]);
  useEffect(() => {
    if (!plays) step.set(ALL);
    if (!live) return;
    let lit = ALL;
    const onTime = (seconds: number) => {
      const now = stepAt(clip, seconds);
      if (now === lit) return;
      lit = now;
      step.set(now);
    };
    live.listen(plays ? onTime : null, () => setTired(true));
    return () => live.listen(null, null);
  }, [live, plays, clip, step]);
  useEffect(() => {
    if (!live) return;
    let there = true;
    live.drawn().then(() => {
      if (there) setShown(true);
    });
    return () => {
      there = false;
    };
  }, [live]);

  // Where the rep isn't played, one end of it fades into the other.
  useEffect(() => {
    if (plays || !moves || !running) return;
    let fade: ReturnType<typeof setTimeout> | undefined;
    const hold = setTimeout(() => {
      setFaded(true);
      fade = setTimeout(() => {
        setFar((was) => !was);
        setFaded(false);
      }, FADE);
    }, HOLD);
    return () => {
      clearTimeout(hold);
      clearTimeout(fade);
      setFaded(false);
    };
  }, [plays, moves, running, far]);

  const turn = useTurning(
    () => live,
    () => setView(null),
  );
  const see = (id: string) => {
    Haptics.selectionAsync();
    setView(id);
    live?.setView(id, still);
  };

  return (
    <View>
      {failed ? (
        <View style={[styles.instead, { height }]}>
          <PrintView print={{ of: 'lifter', ...exercise, large: true }} width={Math.round(height * 0.72)} />
        </View>
      ) : (
        <GestureDetector gesture={turn}>
          <Animated.View
            accessible
            accessibilityRole="image"
            accessibilityLabel={moves ? `${exercise.name}, one rep, looping` : exercise.name}
            style={{
              height,
              opacity: shown && !faded ? 1 : 0,
              transitionProperty: 'opacity',
              transitionDuration: FADE,
            }}>
            <LiveLifter exercise={exercise} height={height} onLive={onLive} onFail={() => setFailed(true)} />
          </Animated.View>
        </GestureDetector>
      )}
      {!failed && (
        <View style={styles.controls}>
          {moves ? (
            <RoundButton
              icon={paused ? { ios: 'play.fill', android: 'play_arrow' } : { ios: 'pause.fill', android: 'pause' }}
              filled
              label={paused ? 'Play' : 'Pause'}
              size={CONTROL}
              onPress={() => {
                Haptics.selectionAsync();
                setPaused(!paused);
              }}
            />
          ) : (
            <View style={styles.round} />
          )}
          <View accessibilityRole="radiogroup" style={styles.views}>
            {clip.views.map(({ id, label }) => (
              <ViewWord key={id} label={label} chosen={id === view} onPress={() => see(id)} />
            ))}
          </View>
          {plays ? (
            <Half
              on={slow}
              onPress={() => {
                Haptics.selectionAsync();
                setSlow(!slow);
              }}
            />
          ) : (
            <View style={styles.round} />
          )}
        </View>
      )}
      {cues && (
        <View style={styles.steps}>
          {cues.map((cue, i) => (
            <Step key={cue} i={i} cue={cue} step={step} />
          ))}
        </View>
      )}
    </View>
  );
}

function ViewWord({ label, chosen, onPress }: { label: string; chosen: boolean; onPress: () => void }) {
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: chosen }}
      onPress={onPress}
      style={({ pressed }) => [styles.view, pressed && !chosen && styles.pressed]}>
      <Text
        maxFontSizeMultiplier={1.2}
        style={[words.text, chosen && words.strong, { color: chosen ? paper.ink : paper.dim }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function Half({ on, onPress }: { on: boolean; onPress: () => void }) {
  const paper = usePaper();
  return (
    <PressScale
      accessibilityLabel="Half Speed"
      accessibilityState={{ selected: on }}
      scale={0.95}
      onPress={onPress}
      style={[styles.round, { backgroundColor: on ? paper.ink : paper.quiet }]}>
      <Text allowFontScaling={false} style={[words.text, words.strong, { color: on ? paper.page : paper.ink }]}>
        ½×
      </Text>
    </PressScale>
  );
}

const ALL = -1;
/** How much of its strength a step that isn't lit has. */
const UNLIT = { dark: 0.62, light: 0.66 };

/** One of the steps: lit while the lifter's at it. */
function Step({ i, cue, step }: { i: number; cue: string; step: SharedValue<number> }) {
  const paper = usePaper();
  const c = useColors();
  const lit = useDerivedValue(() => step.get() === ALL || step.get() === i);
  const low = UNLIT[paper.dark ? 'dark' : 'light'];
  const to = (opacity: number) => {
    'worklet';
    return withTiming(opacity, { duration: LIGHTS, reduceMotion: ReduceMotion.Never });
  };
  const said = useAnimatedStyle(() => ({ opacity: to(lit.get() ? 1 : low) }));
  const marked = useAnimatedStyle(() => ({ opacity: to(lit.get() ? 1 : 0) }));
  const unmarked = useAnimatedStyle(() => ({ opacity: to(lit.get() ? 0 : low) }));
  const number = [words.text, words.strong, styles.number];
  return (
    <View accessible accessibilityLabel={`${i + 1}. ${cue}`} style={styles.step}>
      <View>
        <Animated.Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[number, { color: paper.ink }, unmarked]}>
          {i + 1}
        </Animated.Text>
        <Animated.Text
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          style={[number, styles.over, { color: c.accent }, marked]}>
          {i + 1}
        </Animated.Text>
      </View>
      <Animated.Text maxFontSizeMultiplier={HEARD} style={[words.text, styles.cue, { color: paper.ink }, said]}>
        {cue}
      </Animated.Text>
    </View>
  );
}
/** Steps are read from a phone on the floor: they grow with the phone's text further than a heading does. */
const HEARD = 2;

const CONTROL = 48;
/** What's under the picture: its controls so far below it, then the steps. */
const UNDER = { controls: 10, steps: 24, step: 38 };

/** How high the picture is as large as a page this wide has it, and with everything under it still in sight in `room`. */
export function pictureHeight(width: number, room: number): number {
  const under = UNDER.controls + CONTROL + UNDER.steps + 3 * UNDER.step;
  return Math.round(Math.max(300, Math.min((498 * width) / 390, room - under)));
}

const styles = StyleSheet.create({
  instead: { alignItems: 'center', justifyContent: 'center' },
  controls: {
    marginTop: UNDER.controls,
    paddingHorizontal: EDGE,
    height: CONTROL,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  round: { width: CONTROL, height: CONTROL, borderRadius: CONTROL / 2, alignItems: 'center', justifyContent: 'center' },
  views: { flexDirection: 'row', gap: 4 },
  view: { height: CONTROL, paddingHorizontal: 13, justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  steps: { marginTop: UNDER.steps, paddingHorizontal: EDGE },
  step: { flexDirection: 'row', gap: 14, paddingVertical: (UNDER.step - 24) / 2 },
  number: { minWidth: 14 },
  over: { position: 'absolute' },
  cue: { flexShrink: 1 },
});
