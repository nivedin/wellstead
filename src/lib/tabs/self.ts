import type { MainMuscle } from '../ai-protocol';
import { daysAgo, startOfDay } from '../days';
import { rangePlace, type BodyMuscle, type MuscleProgress } from '../muscle-progress';

type Range = readonly [number, number];

/** The main muscles beside the body on Profile, each near its height on it: the front's at its left, the back's at its right. `at` is from the status bar's foot. */
export const beside: { muscle: MainMuscle; side: 'left' | 'right'; at: number }[] = [
  { muscle: 'shoulders', side: 'left', at: 215 },
  { muscle: 'chest', side: 'left', at: 299 },
  { muscle: 'quads', side: 'left', at: 453 },
  { muscle: 'back', side: 'right', at: 243 },
  { muscle: 'glutes', side: 'right', at: 357 },
  { muscle: 'hamstrings', side: 'right', at: 471 },
];
/** The two closest to each other. */
export const CLOSEST = 84;

/** A meter runs to half again the top of the range, so it shows how far past it a muscle went. */
export const reachOf = ([, high]: Range) => high * 1.5;

/** How many of the six are in the goal's range. */
export const inRange = (progress: MuscleProgress[], range: Range) =>
  beside.filter(({ muscle }) => rangePlace(progress.find((p) => p.muscle === muscle)?.sets ?? 0, range) === 'in').length;

/** Started on, a muscle's clearly lit straight away, then all the way at the week's target. */
const FIRST = 0.3;
/** One that's picked is seen, however little it did. */
const PICKED = 0.5;

/** How lit each muscle is: by what it did, or while one's picked, that one alone. */
export function glowsOf(progress: MuscleProgress[], picked: BodyMuscle | null): number[] {
  return progress.map(({ muscle, done }) => {
    const glow = done === 0 ? 0 : FIRST + (1 - FIRST) * Math.min(1, done);
    if (picked === null) return glow;
    return muscle === picked ? Math.max(glow, PICKED) : 0;
  });
}

/** By the day it was, as the workout's own is said: last evening is yesterday, however few hours ago. */
export const lastTrained = (hours: number, now: number) =>
  hours === Infinity ? 'Not trained lately' : daysAgo(now - hours * 3_600_000, startOfDay(now));

/** How wide a digit is, and what's between them, for a size of 1. */
const DIGIT = 0.6;
const COMMA = 0.28;

/** How large a figure can be written in a room so wide, and no larger than `most`. */
export function figureSize(text: string, room: number, most: number): number {
  const wide = [...text].reduce((sum, letter) => sum + (/\d/.test(letter) ? DIGIT : COMMA), 0);
  return wide === 0 ? most : Math.min(most, room / wide);
}
