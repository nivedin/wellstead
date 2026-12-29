import { Canvas, Group, Rect, Shader } from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import {
  Easing,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Body, Layer, make, TINT } from '@/components/one/body';
import { usePictures, type Picture } from '@/components/one/pictures';
import { useBeat } from '@/components/one/scene';
import type { AccentId } from '@/constants/accents';
import type { Exercise } from '@/db/types';
import { exerciseClip } from '@/lib/exercise-clips';
import { tintOf } from '@/lib/one/recolor';
import { exerciseGlow, lookOf, type Figure, type Glow } from '@/lib/one/scenes';
import { FIGURE, REP_FRAMES } from '@/lib/table/lifter';

import * as art from './art';

/** The middle of the exercise's ••• over the picture, how far round it stays clear, and how far on all of it shows. */
const DOTS = { x: 129, y: 41, wide: 11, high: 7, soft: 0.6 };

/**
 * A lifter standing still, and the moments of a rep, side by side: `at` is how far into it they are, from 0 on. They
 * go soft towards the edges, as they're cut from a larger picture, and with `dots` near the •••.
 */
const moving = make(`uniform shader still;
uniform shader rep;
uniform float at;
uniform float dots;${TINT}
half4 main(float2 p) {
  float i = floor(at);
  float past = at - i;
  half4 c = i < 1.0 ? still.eval(p) : rep.eval(p + float2((i - 1.0) * ${FIGURE.width}.0, 0.0));
  if (past > 0.0) c = mix(c, rep.eval(p + float2(i * ${FIGURE.width}.0, 0.0)), past);
  float2 middle = float2(${FIGURE.width / 2}.0, ${FIGURE.height / 2}.0);
  float off = clamp((length((p - float2(${DOTS.x}.0, ${DOTS.y}.0)) / float2(${DOTS.wide}.0, ${DOTS.high}.0)) - 1.0) / ${DOTS.soft}, 0.0, 1.0);
  return tinted(c) * clamp((1.0 - length((p - middle) / middle)) / 0.4, 0.0, 1.0) * mix(1.0, off, dots);
}`);

const BOX = { x: 0, y: 0, ...FIGURE };
const MOMENTS = { ...BOX, width: FIGURE.width * REP_FRAMES };
/** Down, and back up a little slower. */
const DOWN = 300;
const UP = 380;

type Props = {
  exercise: Pick<Exercise, 'name' | 'muscle'>;
  dark: boolean;
  accent: AccentId;
  /** It's this exercise's turn, so its rep is read ahead. */
  ready: boolean;
  /** How many sets have been logged here since the page opened: with each, the lifter does a rep. */
  reps: number;
  /** The exercise's ••• is over its right edge, and what reaches that far fades out before it. */
  dots?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** The lifter beside an exercise's name, the muscles it works lit; one without a clip is the body standing. */
export function Lifter({ exercise, dark, accent, ready, reps, dots = false, style }: Props) {
  const clip = exerciseClip(exercise.name)?.id;
  const still = useReducedMotion();
  const done = useSharedValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (still) return;
    done.set(
      withSequence(
        withTiming(1, { duration: DOWN, easing: Easing.inOut(Easing.cubic) }),
        withTiming(0, { duration: UP, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [reps, still, done]);
  const heat = useDerivedValue(() => 1 + 0.45 * done.get());
  return (
    <Canvas pointerEvents="none" colorSpace="srgb" style={[FIGURE, style]}>
      {clip ? (
        <Rep clip={clip} dark={dark} accent={accent} ready={ready} dots={dots} done={done} />
      ) : (
        <Standing figure={lookOf(exercise, false) as Figure} glow={exerciseGlow(exercise)} dark={dark} accent={accent} heat={heat} />
      )}
    </Canvas>
  );
}

type RepProps = Pick<Props, 'dark' | 'accent' | 'ready' | 'dots'> & { clip: string; done: ReturnType<typeof useSharedValue<number>> };

function Rep({ clip, dark, accent, ready, dots, done }: RepProps) {
  const side = dark ? art.dark : art.light;
  // Kept once it's had its turn: the last set's rep is done as the turn passes on.
  const [had, setHad] = useState(ready);
  if (ready && !had) setHad(true);
  const still = usePictures(side, [`lifter-${clip}`])?.[0];
  const rep = usePictures(side, had ? [`rep-${clip}`] : [])?.[0];
  const beat = useBeat();
  const tint = tintOf(accent);
  const moves = rep !== undefined;
  const uniforms = useDerivedValue(() => {
    beat.get();
    return { ...tint, at: moves ? done.get() * REP_FRAMES : 0, dots: dots ? 1 : 0 };
  });
  if (!still) return null;
  return (
    <Rect {...BOX}>
      <Shader source={moving} uniforms={uniforms}>
        <Layer image={still.image} on={BOX} />
        <Layer image={(rep ?? still).image} on={MOMENTS} />
      </Shader>
    </Rect>
  );
}

const framed = (pictures: Picture[]): Picture[] => pictures.map((picture) => ({ ...picture, to: BOX }));

type StandingProps = { figure: Figure; glow: Glow; dark: boolean; accent: AccentId; heat: ReturnType<typeof useSharedValue<number>> };

/** The body standing, in a canvas of `FIGURE`'s size, its muscles lit by how much they work. */
export function Standing({ figure, glow, dark, accent, heat }: StandingProps) {
  const pictures = usePictures(dark ? art.dark : art.light, [`${figure}-0`, `${figure}-1`]);
  const masks = usePictures(art.mask, [0, 1, 2, 3].map((i) => `${figure}-${i}`));
  const beat = useBeat();
  const level = useDerivedValue(() => heat.get() + beat.get() * 0.0051);
  if (!pictures || !masks) return null;
  return (
    <Group>
      <Body pictures={framed(pictures)} masks={framed(masks)} glow={glow} heat={level} accent={accent} />
    </Group>
  );
}
