import { Vector3, type Matrix4 } from 'three';

import rigFile from '../../../assets/body/rig.json';

import { phase, poseAt, repSeconds, type Clip, type Vec3 } from '../motion/clips';
import { orbitFraming, anglesOf, type Ball, type Band } from '../motion/framing';
import { rigBones, type Poser } from '../motion/solver';

/** What the live lifter is worked out with, apart from drawing it. */

/** The part of a picture that's kept clear round the lifter, and how wide the lens is, in degrees. */
export const BAND: Band = { top: 0.165, bottom: 0.044, side: 0.012 };
export const FOV = 32;

/** Z up, which the clips are in, and Y up, which the framing works in. */
export const toY = (v: Vector3) => new Vector3(v.x, v.z, -v.y);
export const toZ = (v: Vector3, out: Vector3) => out.set(v.x, -v.z, v.y);

const radii = rigFile.radius as Record<string, number>;

/** The part of the lifter that's off the picture's foot when only their upper body is wanted. */
const BELOW = ['shin', 'foot', 'toe'];

/**
 * Everything the lifter reaches in a rep, `place` being where in the room that is; or, `upper`, all but their legs. What
 * they lift may leave the picture at its sides.
 */
export function liveReach(clip: Clip, poser: Poser, place: Matrix4, { samples = 6, upper = false } = {}): Ball[] {
  const balls: Ball[] = [];
  const still = clip.poses.length === 1;
  for (let n = 0; n <= (still ? 0 : samples); n++) {
    poser.solve(clip, poseAt(clip, n / samples));
    rigBones.forEach((bone, i) => {
      const part = bone.name.split('.')[0];
      if (upper && BELOW.includes(part)) return;
      const r = radii[part] ?? 0.05;
      for (const along of upper && part === 'thigh' ? [0] : [0, poser.lengths[i]]) {
        balls.push({ at: toY(new Vector3(0, along, 0).applyMatrix4(poser.posed[i]).applyMatrix4(place)), r });
      }
    });
    if (!clip.held) continue;
    // A bar is the first of the two, and the other's on the floor: that's only out of the way when all of them is wanted.
    for (const held of upper && clip.held === 'barbell' ? poser.held.slice(0, 1) : poser.held) {
      const at = new Vector3().setFromMatrixPosition(held).applyMatrix4(place);
      if (clip.held === 'dumbbells') balls.push({ at: toY(at), r: 0.12 });
      else
        for (const x of upper ? [-0.3, 0.3] : [-0.52, 0.52])
          balls.push({ at: toY(at.clone().setX(at.x + x)), r: 0.12 });
    }
  }
  return balls;
}

export type Orbit = { yaw: number; framing: ReturnType<typeof orbitFraming> };
/** A camera's place, `dir` being from the lifter towards it, as a turn, and what one going round at that height sees. */
export function orbitFrom(dir: Vec3, reach: Ball[], aspect: number, band = BAND): Orbit {
  const { yaw, pitch } = anglesOf(toY(new Vector3(...dir)));
  return { yaw, framing: orbitFraming(reach, yaw, pitch, FOV, aspect, band) };
}
/** The same for each of a clip's views. */
export const orbitsOf = (clip: Clip, reach: Ball[], aspect: number, band = BAND): Map<string, Orbit> =>
  new Map(clip.views.map(({ id, dir }) => [id, orbitFrom(dir, reach, aspect, band)]));

/** This near a rep's start, as a share of the way, they're getting ready for it. */
const READY = 0.05;
/**
 * Where the second step's part and the third's start on the way there, for the lifts whose third is said of the far end:
 * "Stand tall, hips through". On the way back they get ready again.
 */
const FAR: Record<string, [number, number]> = {
  deadlift: [READY, 0.75],
  sumo_deadlift: [READY, 0.75],
  hip_thrust: [READY, 0.8],
  glute_bridge: [READY, 0.8],
  upright_row: [READY, 0.8],
  kettlebell_swing: [READY, 0.8],
  // It starts with a dip, and what follows is quick.
  push_press: [0.4, 0.98],
};

/** Which of an exercise's three steps a rep is at: getting ready, the way there, and the way back. */
export function stepAt(clip: Clip, seconds: number): number {
  const { p, farEnd } = phase(clip, seconds);
  const back = !farEnd && seconds % repSeconds(clip) > repSeconds(clip) - clip.tempo[1];
  const far = FAR[clip.id];
  if (!far) return p < READY ? 0 : back ? 2 : 1;
  if (back) return p > 0.9 ? 2 : 0;
  return p < far[0] ? 0 : p < far[1] ? 1 : 2;
}

/**
 * How a lifter is drawn, best first: frames a second, how many places round a point its shadows are looked up at, and how
 * large it's drawn where its edges are smoothed here. A phone that doesn't keep up goes on to the next, and after the last
 * the rep isn't played: its two ends are shown.
 */
export const LEVELS = [
  { fps: 60, taps: 14, fine: 1.25 },
  { fps: 30, taps: 14, fine: 1.25 },
  { fps: 30, taps: 8, fine: 1 },
  { fps: 30, taps: 5, fine: 0.7 },
] as const;

/** The first frames take longer on any phone. Then so many are looked at together, and this many of them may be late. */
const WARM = 14;
const LOOKED = 48;
const LATE = 28;

/** Follows how long frames take: `late` says, given each one's time in ms, when a phone isn't keeping up with so many a second. */
export function createPace() {
  let seen = 0;
  let late = 0;
  return {
    reset() {
      seen = late = 0;
    },
    late(ms: number, fps: number): boolean {
      seen += 1;
      if (seen <= WARM) return false;
      if (ms > (1000 / fps) * 1.4) late += 1;
      if (late >= LATE) {
        seen = late = 0;
        return true;
      }
      if (seen >= WARM + LOOKED) {
        seen = WARM;
        late = 0;
      }
      return false;
    },
  };
}
