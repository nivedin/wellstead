import { camera, spot } from '../one/camera';

/**
 * Someone standing on a round plinth, whose edge is a dial: it turns under a mark, and what's under the mark is the
 * answer. Places are on the 390 × 844 stage.
 */

/** The camera they were taken with. */
export const LENS = camera({ eye: [0, -5.6, 1.25], look: [0, 0, 0.88], fov: 36.65940861854092, shift: [0, -0.010357197730522984] });
/** Where their feet are in the pictures, and where and how large they're shown. */
export const FEET = 628;
export const SHOWN = { feet: 620, k: 0.92 };
/** In the pictures: the top of the head, and the top of what's lit once all of it is. */
const HEAD = 220;
const SHOULDERS = 276;
/** The plinth's own radius, in metres. */
const RADIUS = 0.46;
const RAD = Math.PI / 180;

/** What's on the plinth's edge: a number every `major`, `degrees` round from the last, with `ticks` from one to the next. */
export type Dial = { major: number; degrees: number; ticks: number; size: number; least: number; most: number };

/** A place on the plinth's edge as it's shown: `angle` round from the middle, `z` metres under its top. */
export function onEdge(angle: number, z: number): { x: number; y: number } {
  'worklet';
  const { x, y } = spot(LENS, RADIUS * Math.sin(angle), -RADIUS * Math.cos(angle), z);
  return { x: 195 + (x - 195) * SHOWN.k, y: SHOWN.feet + (y - FEET) * SHOWN.k };
}

export type Tick = { x0: number; y0: number; x1: number; y1: number; wide: number; light: number };
/** A number on the edge: which, where its middle is, how it leans with the edge there, and how lit. */
export type Numeral = { value: number; x: number; y: number; lean: { x: number; y: number }; light: number };

/** What's on the edge with `value` under the mark. */
export function dialAt(value: number, { major, degrees, ticks, least, most }: Dial): { ticks: Tick[]; numerals: Numeral[] } {
  'worklet';
  // Past this the edge has turned away.
  const reach = 74 / degrees;
  const from = Math.ceil(value / major - reach) * ticks;
  const to = Math.floor(value / major + reach) * ticks;
  const seen: { ticks: Tick[]; numerals: Numeral[] } = { ticks: [], numerals: [] };
  for (let i = from; i <= to; i++) {
    const at = (i * major) / ticks;
    if (at < least - 1e-9 || at > most + 1e-9) continue;
    const angle = ((at - value) / major) * degrees * RAD;
    const facing = Math.cos(angle);
    if (facing < 0.2) continue;
    const numbered = i % ticks === 0;
    const a = onEdge(angle, -0.012);
    const b = onEdge(angle, numbered ? -0.04 : -0.029);
    seen.ticks.push({
      x0: a.x,
      y0: a.y,
      x1: b.x,
      y1: b.y,
      wide: (numbered ? 1.8 : 1.2) * (0.45 + 0.55 * facing),
      light: (numbered ? 0.8 : 0.42) * facing ** 1.3,
    });
    if (!numbered) continue;
    const c = onEdge(angle, -0.104);
    const d = onEdge(angle + 0.02, -0.104);
    // A little way round it, as points of the picture there: how far the numeral's own line goes in that.
    const step = 0.02 * RADIUS * 222 * SHOWN.k;
    const near = Math.min(1, Math.max(0, 1 - Math.abs(angle / (degrees * RAD)) * 1.6));
    seen.numerals.push({
      value: at,
      x: c.x,
      y: c.y,
      lean: { x: (d.x - c.x) / step, y: (d.y - c.y) / step },
      light: (0.5 + 0.5 * near) * facing ** 1.5,
    });
  }
  return seen;
}

/** How high in the picture they're lit to, from the feet up, with so much of it done. */
export const litTo = (level: number) => {
  'worklet';
  return 640 + (SHOULDERS - 640) * level;
};

/** How they're drawn for a height, in cm: 1 for 178. It says who's taller, not by how much. */
export const tallFor = (cm: number) => {
  'worklet';
  return 1 + ((cm - 178) / 178) * 0.55;
};

/** Where the top of the head is shown, for a height, with the camera a step `back`: 1 for none. */
export const headAt = (cm: number, back: number) => {
  'worklet';
  return SHOWN.feet + (HEAD - FEET) * tallFor(cm) * SHOWN.k * back;
};

/** Where the rod over the head is in its own picture. */
export const ROD = 217;

/** To the nearest step that's there to choose. */
export const snapped = (value: number, step: number, { least, most }: { least: number; most: number }) => {
  'worklet';
  // In whole steps, so tenths stay tenths.
  const steps = Math.round(value / step);
  const at = step < 1 ? steps / Math.round(1 / step) : steps * step;
  return Math.min(most, Math.max(least, at));
};

/** How long a flick runs on: it slows by the same share every moment. */
export const GLIDE = 260;

/** Where a flick comes to rest: from `value`, at `speed` a second, on a step. */
export const restAt = (value: number, speed: number, step: number, ends: { least: number; most: number }) => {
  'worklet';
  return snapped(value + (speed * GLIDE) / 1000, step, ends);
};

/** How a number is said: a weight to a tenth, a height in feet and inches, a time of day by either clock. */
export type Says = 'tenths' | 'whole' | 'feet' | 'clock' | 'clock12';

export function said(value: number, says: Says): string {
  'worklet';
  switch (says) {
    case 'tenths':
      return value.toFixed(1);
    case 'whole':
      return String(Math.round(value));
    case 'feet': {
      const inches = Math.round(value / 2.54);
      return `${Math.floor(inches / 12)}′${inches % 12}″`;
    }
    case 'clock':
    case 'clock12': {
      const hour = Math.floor(value / 60);
      const minutes = String(Math.round(value) % 60).padStart(2, '0');
      return `${says === 'clock12' ? ((hour + 11) % 12) + 1 : hour}:${minutes}`;
    }
  }
}

/** The dials there are. */
export const DIALS = {
  weight: { major: 1, degrees: 25, ticks: 5, size: 19, least: 30, most: 250 },
  protein: { major: 10, degrees: 25, ticks: 2, size: 19, least: 40, most: 300 },
  entry: { major: 10, degrees: 25, ticks: 2, size: 19, least: 5, most: 120 },
  ml: { major: 50, degrees: 28, ticks: 5, size: 18, least: 10, most: 2000 },
  'fl oz': { major: 2, degrees: 27, ticks: 2, size: 19, least: 1, most: 64 },
  night: { major: 15, degrees: 33, ticks: 3, size: 16.5, least: 18 * 60, most: 23 * 60 + 45 },
} satisfies Record<string, Dial>;

/** How much of the dial goes by under a finger that moves a point: a finger's width of edge for a finger's width. */
export const perPoint = ({ major, degrees }: Dial) => {
  'worklet';
  return major / (degrees * 1.55);
};
