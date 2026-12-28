import type { Exercise } from '@/db/types';

import type { Figure } from '../one/scenes';

/** The lifter beside an exercise's name in the table: how large, in points. */
export const FIGURE = { width: 132, height: 116 };
/** How many moments of a rep there are pictures of, after the one it's still in. */
export const REP_FRAMES = 6;
/** How far from the picture's edges the head stays, and the muscles at work: it's gone soft there. */
const CLEAR = 11;

type Place = { x: number; y: number };
/** The middle of what a picture frames on the stage, and how large the stage is drawn in it. */
type Frame = Place & { scale: number };

/** Pictures framed by eye, by their clip: the rest are framed by `framed`. */
const OWN: Record<string, Frame> = {
  // These three have their near plate clear of the exercise's menu, beside the picture.
  bench_press: { x: 236, y: 470, scale: 0.25 },
  incline_bench_press: { x: 268, y: 481, scale: 0.235 },
  hip_thrust: { x: 230, y: 440, scale: 0.283 },
  overhead_press: { x: 192, y: 384, scale: 0.3 },
  lateral_raise: { x: 196, y: 398, scale: 0.325 },
  triceps_pushdown: { x: 212, y: 416, scale: 0.31 },
  plank: { x: 196, y: 408, scale: 0.25 },
  // What they hold is up at arm's length, over the muscles.
  bench_press_db: { x: 195, y: 448, scale: 0.26 },
  close_grip_bench: { x: 190, y: 460, scale: 0.26 },
  chest_fly_db: { x: 160, y: 450, scale: 0.265 },
  skull_crusher_bb: { x: 165, y: 430, scale: 0.26 },
};

/** What a picture of a lifter shows, on the stage: the muscles at work and all of it by their middles, and the head. */
export type Seen = { lit: Place & { foot: number }; all: Place & { top: number; foot: number }; head: Place & { r: number } };

const between = (v: number, least: number, most: number) => Math.min(most, Math.max(least, v));

type Area = { x: number; y: number; width: number; height: number };

function areaOf({ x, y, scale }: Frame): Area {
  const [width, height] = [FIGURE.width / scale, FIGURE.height / scale];
  return { x: x - width / 2, y: y - height / 2, width, height };
}

/** The part of the stage the small picture of a clip shows. */
export const framed = (clip: string, seen: Seen): Area => areaOf(OWN[clip] ?? frame(seen));

/** The standing body, for an exercise with no clip: down to the hips, or whole when it works the legs. */
export const STANDING: Record<Figure, Frame> = {
  front: { x: 198, y: 381, scale: 0.32 },
  back: { x: 198, y: 376, scale: 0.32 },
  legs: { x: 195, y: 472, scale: 0.222 },
  legsback: { x: 195, y: 458, scale: 0.222 },
};
export const standing = (figure: Figure): Area => areaOf(STANDING[figure]);
/** The same in the large picture beside Profile's lifts: there legs are seen up close, from the waist down. */
const CLOSER: Partial<Record<Figure, Frame>> = {
  legs: { x: 197, y: 535, scale: 0.44 },
  legsback: { x: 196, y: 523, scale: 0.44 },
};
export const standingLarge = (figure: Figure): Area => areaOf(CLOSER[figure] ?? STANDING[figure]);

function frame({ lit, all, head }: Seen): Frame {
  // Between the muscles at work and the lifter's middle: the muscles are what's looked for, the rest says what it is.
  const middle = { x: lit.x * 0.55 + all.x * 0.45, y: lit.y * 0.55 + all.y * 0.45 };
  const close = between(128 / (all.foot - all.top), 0.24, 0.32);
  // With the whole head, unless the lifter would be lost in the picture: a calf raise is a pair of legs.
  const top = head.y - head.r;
  const scale = Math.min(close, (FIGURE.height - 2 * CLEAR) / (lit.foot - top));
  if (scale < 0.215) return { ...middle, scale: close };
  const [wide, tall] = [FIGURE.width / 2 - CLEAR, FIGURE.height / 2 - CLEAR].map((v) => v / scale);
  return {
    x: between(middle.x, head.x + head.r - wide, head.x - head.r + wide),
    y: between(middle.y, lit.foot - tall, top + tall),
    scale,
  };
}

/** The plates a side of the bar in a lifter's picture, in kg: enough to look like a set of it. */
export const platesOn = ({ name }: Pick<Exercise, 'name'>): number[] =>
  /curl|press \(|upright|extension|crusher|good morning/i.test(name) && !/bench|leg/i.test(name) ? [10, 5] : [20];
