import { getWorkletContext, GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { AppState, PixelRatio, StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { hasChip } from '@/lib/gl';
import { isInFront } from '@/lib/in-front';
import { advance, newMove, put, setOff, TAKES } from '@/lib/onboarding/change';
import { lay, waitOf, type Place } from '@/lib/onboarding/pieces';
import type { Run, Show } from '@/lib/onboarding/run';

import { draw, setUp, strike, type Cut, type Stage } from './stage';

/** Pixels to a point, at most: any more can't be told apart in light and glass, and costs over twice as much. */
const SHARPEST = 2;

/** What the pieces are drawn with, as the animation thread has it, and how much the phone's chip manages. */
export type Drawing = Pace & {
  context: number;
  stage: Stage;
  /** Without a chip, as in a simulator, each picture takes a moment: they're drawn only where they come to rest. */
  chip: boolean;
};
type Pace = {
  /** How much of what's drawn on is used. */
  sharp: number;
  /** While they move they're cut no finer than it takes for that. */
  plain: boolean;
  /** At least so long from one picture to the next, in ms: what's asked for faster than the chip draws it would pile up. */
  gap: number;
};

const fine: readonly Place[] = ['years', 'gear', 'days', 'today'];
/** How finely they have to be cut now: a plate is round, and on the move no one sees every step of its edge. */
const cutFor = ({ show, was, move }: Run, plain: boolean): Cut => {
  'worklet';
  const moves = move.on && move.p > 0.02 && move.p < 0.9;
  if (moves && plain) return 'light';
  const round = fine.includes(show.place) || (move.on && fine.includes(was.place));
  return moves ? (round ? 'moving' : 'block') : round ? 'plate' : 'slab';
};

/** Draws them where they are. */
export function paint({ context, stage, sharp, plain }: Drawing, run: Run, seed: number) {
  'worklet';
  const gl = getWorkletContext(context);
  if (!gl) return;
  draw(gl, stage, run.move.now, cutFor(run, plain), sharp, seed);
  gl.flushEXP();
  gl.endFrameEXP();
}

/** What a picture may take to draw, in ms, for one with every frame of a screen that has 120 a second, and for 60 a second. */
const QUICK = 3.2;
const ENOUGH = 8;
const SIXTY = 12;
const looks = [
  { sharp: 1, plain: false },
  { sharp: 0.75, plain: false },
  { sharp: 0.5, plain: true },
];
const SLOWEST: Pace = { sharp: 0.5, plain: true, gap: 28 };

/**
 * The best this phone's chip can do in time. It's asked to draw the hardest moment there is, a loaded bar coming apart,
 * before anything's on the screen, which also has the shaders read by the time they're needed.
 */
function paceOf(gl: ExpoWebGLRenderingContext, stage: Stage, from: Show, to: Show): Pace {
  const move = newMove();
  const turned = { weight: 0, height: 0, protein: 0, beat: 0 };
  const layAt = ({ place, shown, marks, spot }: Show) => lay(move.goal, place, shown, turned, marks, spot);
  layAt(from);
  put(move);
  layAt(to);
  setOff(move, 'page', TAKES.page, (i) => waitOf(from.place, to.place, i));
  advance(move, TAKES.page * 0.42);
  const one = new Uint8Array(4);
  const drawn = (times: number, { sharp, plain }: (typeof looks)[number]) => {
    const began = performance.now();
    for (let i = 0; i < times; i++) draw(gl, stage, move.now, plain ? 'light' : 'moving', sharp, i / times);
    // Asked for one of its pixels, it has to have finished.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
    return (performance.now() - began) / times;
  };
  for (const look of looks) {
    drawn(1, look);
    const each = drawn(3, look);
    if (each < ENOUGH) return { ...look, gap: each < QUICK ? 0 : SIXTY };
  }
  return SLOWEST;
}

/** Something the graphics library made, as the animation thread can have it. */
const own = (made: unknown) => ({ id: (made as { id: number }).id });

/** Everything they're drawn with, once there's something to draw on: null where it can't be had. */
function begin(gl: ExpoWebGLRenderingContext, size: { width: number; height: number }, hardest: readonly [Show, Show]): Drawing | null {
  try {
    const stage = setUp(gl, size, own);
    const chip = hasChip(gl);
    const pace = chip ? paceOf(gl, stage, ...hardest) : { ...looks[0], gap: 0 };
    gl.flushEXP();
    return { ...pace, context: gl.contextId, stage, chip };
  } catch (error) {
    // The pages say what they have to without it.
    console.warn('The pieces can’t be drawn', error);
    return null;
  }
}

const onFront = (changed: () => void) => {
  const changes = AppState.addEventListener('change', changed);
  return () => changes.remove();
};
/** iOS closes an app that draws while it's away, and the watch can have started it with no one there. */
const canDraw = () => process.env.EXPO_OS !== 'ios' || isInFront();

type Props = {
  width: number;
  height: number;
  /** Two pages, for how hard one is to draw on the way to the other. */
  hardest: readonly [Show, Show];
  run: SharedValue<Run | null>;
  drawing: SharedValue<Drawing | null>;
  /** There's something to draw on, or there won't be. */
  onReady: (drawn: boolean) => void;
};

/** What the pieces are drawn on, over the whole page. The animation thread draws on it. */
export function PiecesView({ width, height, hardest, run, drawing, onReady }: Props) {
  const density = PixelRatio.get();
  const sharp = Math.min(SHARPEST, density) / density;
  /** How much of it is drawn on, from its lower left corner: that's what's shown. */
  const [part, setPart] = useState(1);
  const can = useSyncExternalStore(onFront, canDraw);
  const [opened, setOpened] = useState(can);
  if (can && !opened) setOpened(true);

  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    const given = begin(gl, { width, height }, hardest);
    if (!given) return onReady(false);
    setPart(given.sharp);
    // From here on only that thread asks anything of it. Android has no frames while something of its own is over the app,
    // which is still seen behind that: it's drawn at once.
    scheduleOnUI(() => {
      drawing.set(given);
      const now = run.get();
      if (now) paint(given, now, Math.random());
    });
    onReady(true);
  };

  // Before the view goes, and what it's drawn on with it.
  useLayoutEffect(
    () => () =>
      scheduleOnUI(() => {
        const last = drawing.get();
        drawing.set(null);
        const gl = last && getWorkletContext(last.context);
        if (!gl) return;
        strike(gl, last.stage);
        gl.flushEXP();
      }),
    [drawing],
  );

  return (
    <View pointerEvents="none" style={[styles.box, { width, height }]}>
      {opened && (
        <GLView
          enableExperimentalWorkletSupport
          msaaSamples={0}
          onContextCreate={onContextCreate}
          style={[
            styles.drawn,
            { width: width * sharp, height: height * sharp, transform: [{ scale: 1 / (sharp * part) }] },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  drawn: { position: 'absolute', left: 0, bottom: 0, transformOrigin: 'bottom left' },
});
