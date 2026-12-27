import { spot } from '../one/camera';
import { LENS } from '../onboarding/plinth';

/** The bottle's water, in metres: how far in it reaches, and where it stands with none in and with the day's goal. */
const WATER = { across: 0.30294, none: 0.0495, whole: 0.97416 };

/** The top of the water where it's drawn: its middle, and how far it reaches to the sides and towards the eye. */
export type Surface = { x: number; y: number; across: number; down: number };

/** With so much of the goal in it: 0 to 1. */
export function surfaceAt(level: number): Surface {
  'worklet';
  const z = WATER.none + (WATER.whole - WATER.none) * Math.min(1, Math.max(0, level));
  const [near, far] = [spot(LENS, 0, -WATER.across, z), spot(LENS, 0, WATER.across, z)];
  return {
    x: near.x,
    y: (near.y + far.y) / 2,
    across: spot(LENS, WATER.across, 0, z).x - near.x,
    down: (near.y - far.y) / 2,
  };
}

/** How long it goes on moving once some's been poured in, in ms, and how high it does at first. */
export const SLOSH = 1700;
const HIGH = 4.2;

/** How much higher the water stands at one side, `t` from 0 to 1 of the way through its settling. */
export function sloshAt(t: number): number {
  'worklet';
  return t <= 0 || t >= 1 ? 0 : HIGH * Math.sin(t * Math.PI * 6) * (1 - t) ** 2.4;
}
