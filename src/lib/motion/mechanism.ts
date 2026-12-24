import { Matrix4, Vector3 } from 'three';

import { poseAt, type Clip } from './pose';
import { props, type PropName } from './props';
import { fixedProps, type Poser } from './solver';

/** How far a stack rises for each metre of cable paid out: two to one, as most cable stations are. */
const LIFT_PER_CABLE = 0.5;
/** How far a stack rises for each radian a lever arm turns: a cam's reach. */
const LIFT_PER_RADIAN = 0.2;
/** The most a stack rises: the top of its guide rods. */
const MAX_LIFT = 0.7;

const hasMoving = (name: PropName, motion: 'stack' | 'arm') => props[name].some((p) => p.moves === motion);

/**
 * A clip's machines in motion: for each of its fixed pieces, how far its weight stack has risen and how
 * far its arm has turned, read from the poser after each solve. A stack rises as its cable pays out (two
 * to one) or as the arm turns, from where it rests at the easy end of the rep, so it moves exactly with
 * the body and never on its own.
 */
export function createMechanism(clip: Clip, poser: Poser) {
  const fixed = fixedProps(clip);
  const lifts = fixed.map(() => 0);
  const turns = fixed.map(() => 0);
  const stacks = fixed.map((f) => hasMoving(f.prop, 'stack'));
  const arms = fixed.map((f) => hasMoving(f.prop, 'arm'));
  const length = (i: number) => poser.cables[i].from.distanceTo(poser.cables[i].to);

  // The easy end of the rep, where every stack rests.
  poser.solve(clip, poseAt(clip, clip.concentric === 'first' ? 0 : 1));
  const restTurn = poser.arc.turn;
  // Each stack follows the cable whose pulley is nearest its piece: the cable from its own tower.
  const foot = new Vector3();
  const follows = fixed.map((f, n) => {
    if (!stacks[n] || poser.cables.count === 0) return -1;
    foot.setFromMatrixPosition(f.matrix);
    let best = -1;
    for (let i = 0; i < poser.cables.count; i++) {
      // A rope's strands start at its knot, not at a pulley.
      if (clip.rope && i > 0) continue;
      if (best < 0 || poser.cables[i].from.distanceToSquared(foot) < poser.cables[best].from.distanceToSquared(foot)) best = i;
    }
    return best;
  });
  const restLength = follows.map((i) => (i < 0 ? 0 : length(i)));

  return {
    fixed,
    /** Each fixed piece's stack lift, in metres, after `update`. */
    lifts,
    /** Each fixed piece's arm turn about the clip's `arc`, in radians, after `update`. */
    turns,
    stacks,
    arms,
    /** Reads the poser's last solve. */
    update() {
      fixed.forEach((_, n) => {
        let lift = 0;
        if (follows[n] >= 0 && follows[n] < poser.cables.count) lift = (length(follows[n]) - restLength[n]) * LIFT_PER_CABLE;
        else if (clip.arc) lift = Math.abs(poser.arc.turn - restTurn) * LIFT_PER_RADIAN;
        lifts[n] = stacks[n] ? Math.min(Math.max(lift, 0), MAX_LIFT) : 0;
        turns[n] = arms[n] ? poser.arc.turn : 0;
      });
    },
  };
}

export type Mechanism = ReturnType<typeof createMechanism>;

const turnX = new Matrix4();
const back = new Matrix4();

/**
 * A moving part's place in its piece: a stack raised by `lift`, or an arm turned by `turn` about `pivot`.
 * Called every frame, so it makes nothing new.
 */
export function movingMatrix(motion: 'stack' | 'arm', lift: number, turn: number, pivot: Vector3, out = new Matrix4()) {
  if (motion === 'stack') return out.makeTranslation(0, 0, lift);
  return out
    .makeTranslation(pivot.x, pivot.y, pivot.z)
    .multiply(turnX.makeRotationX(turn))
    .multiply(back.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}

/**
 * Which way a cable's pulley faces, kept for the whole clip: its axle level and across the cable's run,
 * so the cable leaves the wheel in the wheel's own plane; a cable straight up or down keeps an axle along X.
 */
export function pulleyAxle(from: Vector3, to: Vector3, out = new Vector3()) {
  const run = new Vector3(to.x - from.x, to.y - from.y, 0);
  if (run.length() < 0.15 * from.distanceTo(to)) return out.set(1, 0, 0);
  return out.set(-run.y, run.x, 0).normalize();
}
