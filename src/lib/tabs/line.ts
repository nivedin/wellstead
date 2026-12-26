import { facingWorked, type WorkedMuscle } from '../muscle-progress';
import { legs } from '../one/scenes';

/**
 * The line-up on Workout: a lifter for each template, one behind the other. Places are points of a 390-wide page.
 * `p` is who stands in front, and lies between two while a finger moves the line.
 */
export type Pose = 'hips-front' | 'hips-back' | 'stand-front' | 'stand-back';

/** The box each lifter's picture is in, about their middle. */
export const BOX = { width: 250, height: 410 };
/** How far down the page the line reaches. */
export const STAGE_FOOT = 532;

/** A template for the legs past this share of its sets stands with its arms down. */
const LEGS = 0.62;

/** How someone stands who trains this: turned to what works. */
export function poseOf(worked: WorkedMuscle[]): Pose {
  const all = worked.reduce((sum, w) => sum + w.sets, 0);
  const low = worked.reduce((sum, w) => sum + (legs.includes(w.muscle) ? w.sets : 0), 0);
  return `${low > LEGS * all ? 'stand' : 'hips'}-${facingWorked(worked) > 0 ? 'back' : 'front'}`;
}

/** The same for a row of them, where no one stands just like the one before. */
export function posesOf(line: WorkedMuscle[][]): Pose[] {
  let before: Pose | null = null;
  return line.map((worked) => {
    let pose = poseOf(worked);
    if (pose === before) pose = (pose.startsWith('hips') ? pose.replace('hips', 'stand') : pose.replace('stand', 'hips')) as Pose;
    before = pose;
    return pose;
  });
}

// ---- Where they stand, as the pictures' camera sees it

type Vec = readonly [number, number, number];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const long = Math.hypot(...a);
  return [a[0] / long, a[1] / long, a[2] / long];
};
const EYE: Vec = [-0.9, -5.4, 1.25];
const LOOK: Vec = [-0.1, 0, 1];
const AHEAD = unit(minus(LOOK, EYE));
const RIGHT = unit(cross(AHEAD, [0, 0, 1]));
const UP = cross(RIGHT, AHEAD);
/** Points a metre takes one metre away, and how many the pictures have to a metre. */
const FOCAL = 1080;
const METRE = 210;

/** Where someone's middle is on the page, and how large they're drawn. */
export type Place = { x: number; y: number; scale: number };

/** The `k`th place in the line, 0 in front. */
export function placeAt(k: number): Place {
  'worklet';
  const x = -0.42 + 0.84 * k - EYE[0];
  const y = k - EYE[1];
  const z = 0.93 - EYE[2];
  const away = x * AHEAD[0] + y * AHEAD[1] + z * AHEAD[2];
  return {
    x: 195 + (FOCAL * (x * RIGHT[0] + y * RIGHT[1] + z * RIGHT[2])) / away,
    y: 284 - (FOCAL * (x * UP[0] + y * UP[1] + z * UP[2])) / away,
    scale: FOCAL / away / METRE,
  };
}

/** How much of someone `k` places back shows: they go into the dark, or by day the haze, and leave past the camera. */
export function seenAt(k: number, dark: boolean): number {
  'worklet';
  if (k < 0) return Math.max(0, k > -1 ? 1 + 0.4 * k : 0.6 + 1.2 * (k + 1));
  return Math.max(0, dark ? 1 - 0.17 * Math.max(0, k - 1) : 1 - 0.2 * Math.max(0, k - 0.4));
}

/** How out of focus someone is who's just been passed, close by, in points. */
export function blurAt(k: number): number {
  'worklet';
  return k < -0.05 ? 3.5 * Math.min(1, -k) : 0;
}

/** The part of the box someone's picture fills. */
type Box = { x: number; y: number; width: number; height: number };
/** Someone this faint isn't there to be tapped. */
const THERE = 0.3;

/** Who's under a finger at `x`, `y`: of those it's on, the nearest one. `boxes` has everyone's in the line. */
export function whoAt(x: number, y: number, p: number, boxes: Box[], dark: boolean): number | null {
  for (let i = Math.max(0, Math.ceil(p - 1)); i < boxes.length; i++) {
    if (seenAt(i - p, dark) <= THERE) continue;
    const at = placeAt(i - p);
    const left = at.x + (boxes[i].x - BOX.width / 2) * at.scale;
    const top = at.y + (boxes[i].y - BOX.height / 2) * at.scale;
    if (x >= left && x <= left + boxes[i].width * at.scale && y >= top && y <= top + boxes[i].height * at.scale) return i;
  }
  return null;
}

// ---- Their names, in a row of their own under them

/** Between one name and the next. */
export const NAME_GAP = 20;
/** How far the names go for a place the line is past either end. */
const PULL = 90;

/** Where each name starts in the row, by how wide they are. */
export function startsOf(widths: number[]): number[] {
  let at = 0;
  return widths.map((width) => {
    const start = at;
    at += width + NAME_GAP;
    return start;
  });
}

/** How far the row is moved, for the name of who's in front to stand at its start. */
export function namesAt(p: number, starts: number[]): number {
  'worklet';
  const last = starts.length - 1;
  if (last < 0) return 0;
  const near = Math.min(last, Math.max(0, p));
  const i = Math.min(last, Math.floor(near));
  const on = near - i;
  const at = starts[i] + (on > 0 ? (starts[i + 1] - starts[i]) * on : 0);
  return -(at + (p - near) * PULL);
}

/** How clear the `j`th name is. */
export function nameSeen(j: number, p: number): number {
  'worklet';
  return 0.26 + 0.74 * Math.max(0, 1 - 1.6 * Math.abs(j - p));
}

// ---- All of them at once

const COLUMNS = 3;
const ROW = 182;
export const WALL_SCALE = 0.345;

/** The `i`th place with everyone in sight. */
export function wallAt(i: number): Place {
  'worklet';
  return { x: 78 + 117 * (i % COLUMNS), y: 196 + ROW * Math.floor(i / COLUMNS), scale: WALL_SCALE };
}

/** How much taller the page's first part gets, for more of them than two rows hold. */
export const wallGrows = (count: number) => ROW * Math.max(0, Math.ceil(count / COLUMNS) - 2);

// ---- Moved by a finger

/** How far a finger goes for one place. */
const STEP = 150;
/** Past either end the line gives this much of what the finger asks, and no further before the first than this. */
const GIVE = 0.3;
const BEFORE = -0.25;
/** What a flick adds, by its speed in places a second: as far as it would have gone in a sixth of one. */
const FLICK = 0.165;
/** The furthest one drag goes. */
const REACH = 2;

/** Where the line is with a finger `by` points from where it was put down, at `from`. */
export function dragged(from: number, by: number, last: number): number {
  'worklet';
  let to = from - by / STEP;
  if (to < 0) to *= GIVE;
  if (to > last) to = last + (to - last) * GIVE;
  return Math.max(BEFORE, to);
}

/** Who comes to stand in front once the finger lets go at `p`, having started at `from`: `speed` is in points a second. */
export function released(p: number, from: number, speed: number, last: number): number {
  'worklet';
  const aim = Math.round(p - (speed / STEP) * FLICK);
  const start = Math.round(from);
  return Math.min(last, Math.max(0, Math.min(start + REACH, Math.max(start - REACH, aim))));
}
