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

/** A bar on the stage: its middle, and its ends from left to right. */
export type Ends = { middle: Spot; left: Spot; right: Spot };

/** The bar whose places, so many metres along it from its middle, are `at` on the stage. */
export function endsOf(at: (along: number) => Spot): Ends {
  const [left, right] = [-1, 1].map((way) => at(way * BEYOND * REACH)).sort((a, b) => a.x - b.x);
  return { middle: at(0), left, right };
}

/** The bar over the rest: where it's lit after work without one. */
export const over: Ends = endsOf((along) => spot(RESTING, HUNG[0] + along, HUNG[1], HUNG[2]));

/** A bar this many points further down the stage. */
export function lowered({ middle, left, right }: Ends, by: number): Ends {
  const down = (at: Spot): Spot => ({ ...at, y: at.y + by });
  return { middle: down(middle), left: down(left), right: down(right) };
}

/** The bar as a lift with pictures of its own leaves it. */
export const barLeft = (lift: Lift): Ends => endsOf((along) => inHands(lift, along));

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
