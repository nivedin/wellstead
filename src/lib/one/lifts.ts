import { BESIDE, HELD, spot, STAGE, type Spot } from './camera';
import type { Lift } from './scenes';

const { width: W, height: H } = STAGE;
const RAD = Math.PI / 180;

/** The row is seen from the same place through a wider lens, so everything on its bar is this much smaller. */
const NARROW = Math.tan(25 * RAD) / Math.tan(30.25 * RAD);

type Facts = {
  /** Its pictures of one rep, from the first to this one. */
  frames: number;
  /** Where the number stands, and the largest it's drawn. */
  foot: number;
  most: number;
};

export const lifts: Record<Lift, Facts> = {
  bench: { frames: 14, foot: 305, most: 220 },
  row: { frames: 10, foot: 300, most: 214 },
};

/** Where the bar is `p` of the way into a rep, from where it's held: towards the feet, and up. */
export function barAt(lift: Lift, p: number): { y: number; z: number } {
  'worklet';
  if (lift === 'row') return { y: HELD[1] + 0.13 * p, z: HELD[2] + 0.34 * p };
  // Down to the chest, in a slight curve.
  const half = p * 2;
  return p <= 0.5
    ? { y: HELD[1] - 0.04 * half, z: HELD[2] - 0.17 * half }
    : { y: HELD[1] - 0.04 - 0.06 * (half - 1), z: HELD[2] - 0.17 - 0.165 * (half - 1) };
}

/** A place on the held bar as this lift's pictures have it. */
export function inHands(lift: Lift, along: number): Spot {
  'worklet';
  const p = spot(BESIDE, along, HELD[1], HELD[2]);
  return lift === 'row'
    ? { x: W / 2 + (p.x - W / 2) * NARROW, y: 0.69 * H + (p.y - 0.56 * H) * NARROW, k: p.k * NARROW }
    : p;
}

/** Moves done one after another, for Skia. */
type Moves = ({ translateX: number } | { translateY: number } | { scale: number })[];

/** The move and scale that take what's drawn on the held bar, near one shoulder, to where the bar is `p` into a rep. */
export function withBar(lift: Lift, shoulder: number, p: number): Moves {
  'worklet';
  const { y, z } = barAt(lift, p);
  const [from, to] = [spot(BESIDE, shoulder, HELD[1], HELD[2]), spot(BESIDE, shoulder, y, z)];
  const k = to.k / from.k;
  const moved: Moves = [{ translateX: to.x }, { translateY: to.y }, { scale: k }, { translateX: -from.x }, { translateY: -from.y }];
  if (lift !== 'row') return moved;
  return [
    { translateX: W / 2 },
    { translateY: 0.69 * H },
    { scale: NARROW },
    { translateX: -W / 2 },
    { translateY: -0.56 * H },
    ...moved,
  ];
}

/** How far down the stage the number has gone with the bar: it stands on it, or on the row, stirs a little. */
export function numberDrop(lift: Lift, p: number): number {
  'worklet';
  const { y, z } = barAt(lift, p);
  return (spot(BESIDE, 0, y, z).y - spot(BESIDE, 0, HELD[1], HELD[2]).y) * (lift === 'row' ? 0.1 : 1);
}
