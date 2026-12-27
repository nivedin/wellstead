import type { Muscle } from '@/db/types';

import { bodyMuscles, facingWorked, type WorkedMuscle } from '../muscle-progress';
import { camera, HUNG, RESTING, spot, STAGE, warp, type Camera, type Spot, type Vec } from '../one/camera';
import { glowOf, legs, type Glow } from '../one/scenes';

/** Today's lifter under the bar, by what the workout trains: from the front or behind, and with their legs when those work. */
export type Under = 'front' | 'back' | 'legs' | 'whole' | 'wholeback';

/** A workout is for the legs past this share of its sets, and for the whole body past the lower one. */
const LEGS = 0.62;
const WHOLE = 0.28;

/** The part of the body a workout is for. */
export type Part = 'upper' | 'legs' | 'whole';
export function partOf(worked: WorkedMuscle[]): Part {
  const all = worked.reduce((sum, w) => sum + w.sets, 0);
  const low = worked.reduce((sum, w) => sum + (legs.includes(w.muscle) ? w.sets : 0), 0) / (all || 1);
  return low > LEGS ? 'legs' : low > WHOLE ? 'whole' : 'upper';
}

/** Which picture shows what's worked. Nothing worked in particular is the body from the front. */
export function underOf(worked: WorkedMuscle[]): Under {
  const behind = facingWorked(worked) > 0;
  const part = partOf(worked);
  if (part === 'upper') return behind ? 'back' : 'front';
  return behind ? 'wholeback' : part;
}

/** A workout's sets are spread out, so a muscle with this share of the most sets is as lit as that one. */
const MAIN = 0.6;

/** How lit each muscle is. Work for the whole body lights all of it, evenly, where nothing else says more. */
export function workGlow(worked: WorkedMuscle[], exercises: { muscle: Muscle }[]): Glow {
  if (worked.length === 0) return glowOf([]).map(() => (exercises.some((e) => e.muscle === 'full_body') ? 0.6 : 0));
  const most = Math.max(...worked.map((w) => w.sets));
  return bodyMuscles.map((muscle) => {
    const sets = worked.find((w) => w.muscle === muscle)?.sets ?? 0;
    return sets === 0 ? 0 : 0.2 + 0.8 * Math.min(1, sets / most / MAIN) ** 1.3;
  });
}

/** What the pictures under the bar were taken with: `scenes.json`'s cameras `under`, `under-whole` and `under-low`. */
const RAD = Math.PI / 180;
const AWAY = 3.4;
const YAW = 28 * RAD;

/** A camera so far below the bar's middle, `at`, that a metre there is `metre` points and it lands on `x`, `y`. */
function below(at: Vec, up: number, metre: number, x: number, y: number): Camera {
  const rise = up * RAD;
  return camera({
    eye: [
      at[0] + Math.sin(YAW) * Math.cos(rise) * AWAY,
      at[1] - Math.cos(YAW) * Math.cos(rise) * AWAY,
      at[2] + Math.sin(rise) * AWAY,
    ],
    look: at,
    fov: (2 * Math.atan(STAGE.height / 2 / (metre * AWAY))) / RAD,
    shift: [x / STAGE.width, (STAGE.height / 2 - y) / STAGE.height],
  });
}

/** Overhead, seen from the front and from behind, and at the shoulders of someone squatting. */
const OVER: Vec = [0, -0.02, 1.985];
const BEHIND: Vec = [0, 0.02, 1.985];
const SQUAT: Vec = [0, -0.1, 1.66];

const views: Record<Under | 'rest', { camera: Camera; bar: Vec }> = {
  front: { camera: below(OVER, -15, 300, -6, 216), bar: OVER },
  back: { camera: below(BEHIND, -15, 300, -6, 216), bar: BEHIND },
  legs: { camera: below(SQUAT, -10, 238, -4, 188), bar: SQUAT },
  whole: { camera: below(OVER, -13, 238, -4, 180), bar: OVER },
  wholeback: { camera: below(BEHIND, -13, 238, -4, 180), bar: BEHIND },
  // One at a Time's rest, higher up the page.
  rest: { camera: RESTING, bar: HUNG },
};
/** How much further up a rest day's picture is than One at a Time's rest. */
export const RAISED = 80;

/** The sheet a name is written on: it stands on the bar, a point of it to a millimetre there. */
export const SHEET = { width: 1400, height: 500 };
/** From the bar's middle to its top. */
const HALF = 0.0135;

const raised = (at: Spot, by: number): Spot => ({ ...at, y: at.y - by });

/** Where a place on the bar is on the stage, `along` it from its middle and `up` from its top, in metres. */
export function onBar(view: Under | 'rest', along: number, up = 0): Spot {
  const { camera, bar } = views[view];
  return raised(spot(camera, bar[0] + along, bar[1], bar[2] + HALF + up), view === 'rest' ? RAISED : 0);
}

/** The matrix that stands the sheet on the bar. */
export function standing(view: Under | 'rest'): number[] {
  const [w, h] = [SHEET.width / 2000, SHEET.height / 1000];
  return warp(SHEET.width, SHEET.height, [onBar(view, -w, h), onBar(view, w, h), onBar(view, w), onBar(view, -w)]);
}

/** How the picture fades to the page at its foot: from here to here on the stage. */
export const fades: Record<Under | 'rest', readonly [number, number]> = {
  front: [455, 548],
  back: [455, 548],
  legs: [492, 572],
  whole: [496, 576],
  wholeback: [496, 576],
  rest: [455, 548],
};
