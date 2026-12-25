import { HUNG, RESTING, spot, type Spot } from './camera';
import { inHands } from './lifts';
import type { Lift } from './scenes';

/** How far along the bar its picture reaches, each way, in metres. */
const REACH = 0.655;
/** Half the bar's thickness, in metres. */
const HALF = 0.0143;
/** How far from the middle the glow reaches when the bar is at its hottest, in points. */
export const GLOWING = 236;
/** Past its ends, as the glow runs off the stage. */
const BEYOND = 1.62;

/** The hot part of the bar on the stage: its middle, which way it runs, its half thickness there and per point along it. */
export type HotBar = { x: number; y: number; dx: number; dy: number; half: number; grows: number; from: number; to: number };

type Ends = { middle: Spot; left: Spot; right: Spot };

const hung = (u: number) => spot(RESTING, HUNG[0] + u * REACH, HUNG[1], HUNG[2]);

/** The bar over the rest, whose left is the near end of the bar in the lifter's hands. */
const over: Ends = { middle: hung(0), left: hung(-BEYOND), right: hung(BEYOND) };

/** The bar as a lift leaves it, `lower` points down where the lifter stands lower. Null for work without a bar: it's lit where it hangs. */
export function barLeft(lift: Lift | null, lower = 0): Ends {
  if (lift === null) return over;
  const held = (u: number) => {
    const p = inHands(lift, -u * REACH);
    return { ...p, y: p.y + lower };
  };
  return { middle: held(0), left: held(-BEYOND), right: held(BEYOND) };
}

const mix = (a: number, b: number, t: number) => {
  'worklet';
  return a + (b - a) * t;
};

/** The hot bar `swing` of the way from where a lift left it to over the rest. */
export function hotBar(left: Ends, swing: number): HotBar {
  'worklet';
  const at = (end: 'middle' | 'left' | 'right') => ({
    x: mix(left[end].x, over[end].x, swing),
    y: mix(left[end].y, over[end].y, swing),
    k: mix(left[end].k, over[end].k, swing) * HALF,
  });
  const [middle, a, b] = [at('middle'), at('left'), at('right')];
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  const [dx, dy] = [(b.x - a.x) / long, (b.y - a.y) / long];
  const along = (p: { x: number; y: number }) => (p.x - middle.x) * dx + (p.y - middle.y) * dy;
  const [from, to] = [along(a), along(b)];
  return { x: middle.x, y: middle.y, dx, dy, half: middle.k, grows: (b.k - a.k) / (to - from), from, to };
}
