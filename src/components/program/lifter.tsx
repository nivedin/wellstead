import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { TAP } from '@/components/body/body-view';
import { LiveLifter, type Made } from '@/components/exercise/live-lifter';
import { tintOf } from '@/components/one/body';
import { usePaper } from '@/components/one/paper';
import type { Live } from '@/components/one/studio/live';
import { PrintView } from '@/components/tabs/print';
import { useAccent } from '@/constants/theme';
import { exerciseLibrary } from '@/db/exercise-library';
import type { TrainingGoal, Unit } from '@/db/types';
import { experiences, type Experience } from '@/lib/ai-protocol';
import { exerciseClip } from '@/lib/exercise-clips';
import { fadeIn, fadeOut } from '@/lib/motion';
import { repSeconds } from '@/lib/motion/clips';
import { loaded, reload, slideTime, type Slide } from '@/lib/one/iron';
import { aheadOf, heftFor, liftFor, platesFor, type Gear, type Lift } from '@/lib/program-lifts';
import { useTurning } from '@/lib/use-turning';

/** They do this many reps of a lift before they go on to the next, and wait with that this long after a finger turned them, in ms. */
const REPS = 3;
const TURNED = 3000;
/** Where the rep isn't played: how far into it they're held, and how long one lift takes to fade into another, in ms. */
const HELD = 0.7;
const FADE = 220;
/** How much of them is left with nothing to train with. */
const IDLE = 0.28;
/** A plate is felt as it lands, this long before it has stopped, in ms. */
const LANDS = 90;
/** What they may be asked for next takes a moment to make: it's made while they're at it, one thing every so many ms. */
const EACH = 120;

/** What's kept clear round them, as shares of the picture; and over how much of it the words' side goes into the page. */
const BAND = { top: 0.03, bottom: 0.06, side: 0.03 };
const EDGE = 44;

const exerciseOf = ({ name }: Lift) => exerciseLibrary.find((e) => e.name === name)!;

type Props = {
  goal: TrainingGoal;
  /** What they train with. */
  gear: Gear | null;
  /** What they lift is heavier for someone who has trained longer. */
  experience: Experience;
  unit: Unit;
  /** There's nothing to train with: they wait. */
  idle: boolean;
  /** How large the picture is. It doesn't change once it's there. */
  width: number;
  height: number;
  /** What they'll train with is in their hands. */
  onHeld: () => void;
  /** They've done their reps. */
  onDone: () => void;
  onTap: () => void;
};

/** Our lifter training as a program will have them. Given something else to do, they put down what they hold and go on to it. */
export function ProgramLifter({ goal, gear, experience, unit, idle, width, height, onHeld, onDone, onTap }: Props) {
  const lift = liftFor(goal, gear);
  const plates = platesFor(gear, lift, experience, unit);
  const heft = heftFor(gear, experience);
  const { dark, page } = usePaper();
  const accent = useAccent();
  const still = useReducedMotion();
  const focused = useIsFocused();
  const [on, setOn] = useState<{ live: Live; made: Made } | null>(null);
  /** The lift that was last seen drawn. */
  const [seen, setSeen] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  /** This phone can't keep up with it. */
  const [tired, setTired] = useState(false);
  const plays = !still && !tired;
  const doing = useRef<{ live: Live; lift: string; slides: Slide[]; since: number } | null>(null);
  const turnedAt = useRef(-TURNED);
  const exercise = exerciseOf(lift);

  const onLive = (live: Live | null, made?: Made) => {
    setOn(live && made ? { live, made } : null);
    if (!live) return setSeen(null);
    if (!live.plays()) setTired(true);
  };

  useEffect(() => {
    on?.live.setLook({ dark, tint: tintOf(accent) });
  }, [on, dark, accent]);

  const held = useEffectEvent(onHeld);
  useEffect(() => {
    if (!on) return;
    const { live, made } = on;
    const now = doing.current?.live === live ? doing.current : { live, lift: made.doing.name, slides: [], since: 0 };
    const fresh = now !== doing.current;
    doing.current = now;
    const load = (slides: Slide[]) => {
      Object.assign(now, { slides, since: performance.now() });
      live.load(slides, unit);
    };
    const goOn = (atOnce: boolean) => {
      const next = made.shootOf(exerciseOf(lift));
      if (!next) return;
      now.lift = lift.name;
      live.change(next, lift, { heft, still: atOnce, held: () => held() });
      load(loaded(plates, unit));
    };

    if (fresh) {
      if (now.lift !== lift.name) goOn(true);
      else {
        load(loaded(plates, unit));
        live.setHeft(heft, true);
      }
    } else if (now.lift !== lift.name) {
      if (plays) goOn(false);
      else {
        // Once they've faded away.
        const gone = setTimeout(() => {
          goOn(true);
          held();
          live.drawn().then(() => setSeen(lift.name));
        }, FADE);
        return () => clearTimeout(gone);
      }
    } else {
      const slides = reload(now.slides, performance.now() - now.since, plates, unit);
      const changes = slideTime(slides) > 0;
      if (changes) load(plays ? slides : loaded(plates, unit));
      live.setHeft(heft, !plays);
      if (changes) {
        const lands = setTimeout(
          () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
          plays ? Math.max(0, slideTime(slides) - LANDS) : 0,
        );
        return () => clearTimeout(lands);
      }
    }
    let there = true;
    live.drawn().then(() => {
      if (there) setSeen(lift.name);
    });
    return () => {
      there = false;
    };
  }, [on, lift, plates, heft, unit, plays]);

  const there = seen !== null;
  useEffect(() => {
    if (!on || !there) return;
    const { live, made } = on;
    const ahead = aheadOf(goal).flatMap(([gear, lift]) =>
      (gear === 'barbell' ? experiences : (['beginner'] as const)).map((experience) => ({
        lift,
        plates: platesFor(gear, lift, experience, unit),
      })),
    );
    const making = setInterval(() => {
      const next = ahead.shift();
      if (!next) return clearInterval(making);
      if (next.lift.name === doing.current?.lift) return;
      const shoot = made.shootOf(exerciseOf(next.lift));
      if (!shoot) return;
      if (shoot.barbell) shoot.load(loaded(next.plates, unit), unit);
      live.prepare(shoot);
    }, EACH);
    return () => clearInterval(making);
  }, [on, there, goal, unit]);

  useEffect(() => {
    if (!on) return;
    on.live.hold(plays ? null : HELD);
    on.live.play(plays && there && focused && !idle);
  }, [on, plays, there, focused, idle]);

  const done = useEffectEvent(onDone);
  useEffect(() => {
    if (!on || !plays) return;
    const rep = repSeconds(exerciseClip(lift.name)!);
    let reps = 0;
    on.live.listen(
      (seconds) => {
        const by = Math.floor(seconds / rep);
        if (by === reps) return;
        reps = by;
        if (reps >= REPS && performance.now() - turnedAt.current > TURNED) done();
      },
      () => setTired(true),
    );
    return () => on.live.listen(null, null);
  }, [on, plays, lift]);

  const turn = useTurning(
    () => on?.live,
    () => {
      turnedAt.current = performance.now();
    },
  );
  const tap = useTapGesture({ runOnJS: true, maxDistance: TAP, onActivate: onTap });
  const gestures = useExclusiveGestures(turn, tap);

  if (failed) {
    return (
      <View style={[styles.instead, { width, height }]}>
        <Animated.View
          key={lift.name}
          entering={fadeIn(FADE)}
          exiting={fadeOut(FADE)}
          style={{ opacity: idle ? IDLE : 1 }}>
          <PrintView
            print={{ of: 'lifter', name: exercise.name, muscle: exercise.muscle, large: true }}
            width={width}
          />
        </Animated.View>
      </View>
    );
  }
  const away = !there || (!plays && seen !== lift.name);
  return (
    <View style={{ width, height }}>
      <GestureDetector gesture={gestures}>
        <Animated.View
          accessible
          accessibilityRole="image"
          accessibilityLabel={exercise.name}
          style={{
            width,
            height,
            opacity: away ? 0 : idle ? IDLE : 1,
            transitionProperty: 'opacity',
            transitionDuration: FADE,
          }}>
          <LiveLifter
            exercise={exercise}
            seen={lift}
            posts={false}
            height={height}
            view={{ fade: [0, 0.16 * height, height - 10, height - 2], band: BAND }}
            onLive={onLive}
            onFail={() => setFailed(true)}
          />
        </Animated.View>
      </GestureDetector>
      <View style={[styles.edge, { experimental_backgroundImage: `linear-gradient(90deg, ${page}, ${page}00)` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  instead: { alignItems: 'flex-end', justifyContent: 'center' },
  edge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: EDGE, pointerEvents: 'none' },
});
