import { exerciseClip } from '../exercise-clips';
import type { Band } from '../motion/framing';
import type { Vec3 } from '../motion/pose';
import { lifts } from './lifts';
import { isLift, type Look } from './scenes';

/** What an exercise's picture needs said beyond the rule: how far into the rep it's held, where it's seen from, what fills the stage. */
export type Shot = {
  /** How far into the rep the lifter is held, where the muscles work. */
  p?: number;
  /** From the lifter towards the camera. */
  dir?: Vec3;
  /** The part of the lifter that fills the stage. */
  focus?: 'all' | 'upper';
  band?: Band;
  /** Seen and lit as the bench press is. */
  bench?: true;
};

/** Low on the stage, clear of the number. */
const LOW: Band = { top: 0.32, bottom: 0.2, side: 0.04 };
/** On the back on a bench, seen from beside the head. */
const ON_BACK: Shot = { p: 0, dir: [2.1, 1.3, 0.8], focus: 'upper', band: { top: 0.33, bottom: 0.25, side: -0.02 } };
const ON_TOES: Shot = { p: 0.95, dir: [1.25, 1.5, 0.1], band: { top: 0.275, bottom: 0.15, side: 0 } };
const FACE_DOWN: Shot = { focus: 'all', band: { top: 0.35, bottom: 0.26, side: -0.1 } };

/** By the clip's id. One that isn't here is seen by the rule alone. */
export const shots: Record<string, Shot> = {
  // Lying and sitting
  close_grip_bench: { p: 0, bench: true },
  bench_press_db: ON_BACK,
  chest_fly_db: { ...ON_BACK, p: 0.6 },
  skull_crusher_bb: { ...ON_BACK, p: 0.12 },
  incline_bench_press: { p: 0.9, dir: [1.4, -1.3, 0.5], band: LOW },
  incline_bench_press_db: { p: 0.9, dir: [1.3, -1.5, 0.5], band: LOW },
  arnold_press: { p: 0.15 },
  seated_overhead_press_db: { p: 0.1 },
  glute_bridge: { p: 1, dir: [1.9, -0.9, 0.5], band: { top: 0.36, bottom: 0.24, side: 0 } },
  hip_thrust: { p: 1, dir: [1.6, -1.3, 0.45], band: { top: 0.34, bottom: 0.2, side: 0 } },
  leg_press: { p: 0.5, dir: [1.8, -0.15, 0.5], band: LOW },
  lying_leg_curl: { p: 0.7, dir: [1.9, 1.0, 0.7], band: { top: 0.34, bottom: 0.22, side: 0 } },
  push_up: { ...FACE_DOWN, p: 0.45, dir: [1.5, -1.45, 0.55] },
  plank: { ...FACE_DOWN, p: 0, dir: [2.1, -2.27, 0.68] },
  // Bent over
  good_morning: { band: LOW },
  romanian_deadlift: { band: LOW },
  romanian_deadlift_db: { band: LOW },
  stiff_leg_deadlift: { band: LOW },
  triceps_kickback: { p: 0.9, dir: [2.0, -0.35, 0.3], band: LOW },
  rear_delt_fly: { p: 0.9, dir: [1.0, -1.7, 1.15], band: LOW },
  // Standing
  deadlift: { p: 0.45, focus: 'all' },
  sumo_deadlift: { p: 0.4 },
  smith_squat: { dir: [0.35, -1.9, 0.3], band: { top: 0.275, bottom: 0.13, side: 0 } },
  calf_raise: ON_TOES,
  calf_raise_db: ON_TOES,
  overhead_press: { p: 0 },
  push_press: { p: 0 },
  lateral_raise: { p: 0.9, band: { top: 0.3, bottom: 0.23, side: 0 } },
  band_pull_apart: { p: 0.9, dir: [1.5, -1.4, 0.34], band: { top: 0.3, bottom: 0.3, side: 0 } },
  cable_curl: { dir: [1.95, -1.15, 0.34] },
  // Hanging
  hanging_leg_raise: { p: 0.85, band: LOW },
};

/** Where the number stands behind each figure, and the largest it's drawn: a clock, and any other. */
export const stands = {
  front: { foot: 286, most: 196, clock: 150 },
  back: { foot: 286, most: 196, clock: 150 },
  legs: { foot: 290, most: 196, clock: 150 },
  legsback: { foot: 290, most: 196, clock: 150 },
  plank: { foot: 322, most: 200, clock: 162 },
};

/** The same for what an exercise shows, whichever that is. */
export function standOf(look: Look, name: string): { foot: number; most: number } {
  if (look === 'drawn') return numberOf(name);
  return isLift(look) ? lifts[look] : stands[look];
}

/** Where the number stands behind an exercise's picture, and the largest it's drawn. */
export function numberOf(name: string): { foot: number; most: number } {
  const clip = exerciseClip(name);
  return clip && shots[clip.id]?.bench ? lifts.bench : { foot: 286, most: 196 };
}
