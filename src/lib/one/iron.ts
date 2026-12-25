import type { Unit } from '@/db/types';

/** One plate of a rack: what's on it, its radius and its width, in metres. */
export type Plate = { weight: number; r: number; w: number };

/** The racks the pictures were made for, largest first. */
const RACKS: Record<Unit, Plate[]> = {
  kg: [
    { weight: 25, r: 0.225, w: 0.062 },
    { weight: 20, r: 0.225, w: 0.052 },
    { weight: 15, r: 0.16, w: 0.05 },
    { weight: 10, r: 0.158, w: 0.038 },
    { weight: 5, r: 0.16, w: 0.027 },
    { weight: 2.5, r: 0.11, w: 0.021 },
    { weight: 1.25, r: 0.078, w: 0.015 },
  ],
  lb: [
    { weight: 45, r: 0.225, w: 0.052 },
    { weight: 35, r: 0.186, w: 0.046 },
    { weight: 25, r: 0.16, w: 0.04 },
    { weight: 10, r: 0.142, w: 0.027 },
    { weight: 5, r: 0.11, w: 0.021 },
    { weight: 2.5, r: 0.084, w: 0.016 },
  ],
};

/** Every plate there's a picture of. */
export const rackOf = (unit: Unit): number[] => RACKS[unit].map((p) => p.weight);

export const plateOf = (weight: number, unit: Unit): Plate | undefined => RACKS[unit].find((p) => p.weight === weight);

/** Where the sleeve starts and ends from the bar's middle, and its radius. */
export const SHOULDER = 0.672;
export const END = 1.09;
export const SLEEVE = 0.0248;
/** The air between two plates. */
const GAP = 0.0008;
/** The largest plate and its gap: where the small plates were pictured, as if one was on already. */
const BIG = 0.0628;
/** How far out a plate starts from, sliding on, and goes to, sliding off. */
const AWAY = 0.3;

/** Where a plate's outer face was when it was pictured, from the bar's middle. */
export function pictured({ weight, w }: Plate, unit: Unit): number {
  'worklet';
  return SHOULDER + (weight >= (unit === 'kg' ? 15 : 35) ? 0 : BIG) + w;
}

/** A plate on the bar, or on its way on or off it: how far in it sits, and how it gets there from where it was. */
export type Slide = Plate & {
  /** Its inner face's place on the sleeve, from the shoulder. */
  at: number;
  /** How far out from there it is, and how solid, from the start of the move to its end. */
  from: number;
  to: number;
  faint: number;
  solid: number;
  /** When it moves, in ms from the change. */
  wait: number;
  ms: number;
  leaving: boolean;
};

/** A plate as it's drawn: how far out from its place, and how solid. */
export type Placed = { off: number; alpha: number };

const settled = (plate: Plate, at: number): Slide => ({
  ...plate,
  at,
  from: 0,
  to: 0,
  faint: 1,
  solid: 1,
  wait: 0,
  ms: 0,
  leaving: false,
});

const clamp = (v: number) => {
  'worklet';
  return Math.min(1, Math.max(0, v));
};

/** Where a plate is `t` ms into a change. */
export function slideAt(s: Slide, t: number): Placed {
  'worklet';
  if (s.ms === 0) return { off: s.to, alpha: s.solid };
  const k = clamp((t - s.wait) / s.ms);
  // On, it slows into its place; off, it gathers speed.
  const eased = s.leaving ? k * k : 1 - (1 - k) ** 3;
  const shown = s.leaving ? clamp((k - 0.35) / 0.65) : clamp(k * 2.4);
  return { off: s.from + (s.to - s.from) * eased, alpha: s.faint + (s.solid - s.faint) * shown };
}

/** How long a change takes, to its last plate's end. */
export const slideTime = (slides: Slide[]): number => Math.max(0, ...slides.map((s) => s.wait + s.ms));

/** The plates of one side of the bar, largest first and as many as the sleeve holds. */
export function loaded(plates: number[], unit: Unit): Slide[] {
  let at = 0;
  const on: Slide[] = [];
  for (const weight of plates) {
    const plate = plateOf(weight, unit);
    if (!plate || SHOULDER + at + plate.w > END) break;
    on.push(settled(plate, at));
    at += plate.w + GAP;
  }
  return on;
}

/**
 * The change from one load to another, `t` ms into the change before: what's the same from the shoulder out stays, the
 * rest slides off, and the new plates slide on one after another once it's out of their way. A plate caught halfway
 * goes on from where it is.
 */
export function reload(before: Slide[], t: number, plates: number[], unit: Unit): Slide[] {
  const want = loaded(plates, unit);
  const on = before.filter((s) => !s.leaving);
  let same = 0;
  while (same < want.length && on[same]?.weight === want[same].weight) same++;
  const now = (s: Slide) => {
    const { off, alpha } = slideAt(s, t);
    return { from: off, faint: alpha };
  };
  // What's left of a move, so a plate that was still sliding on arrives when it would have.
  const rest = (s: Slide) => ({ ...s, ...now(s), wait: Math.max(0, s.wait - t), ms: Math.max(0, s.ms - Math.max(0, t - s.wait)) });
  const off = [
    ...before.filter((s) => s.leaving).map(rest),
    ...on.slice(same).map((s, i) => ({ ...s, ...now(s), to: AWAY, solid: 0, wait: i * 20, ms: 190, leaving: true })),
  ].filter((s) => s.ms > 0);
  const swapping = on.length > same;
  return [
    ...on.slice(0, same).map(rest),
    ...want.slice(same).map((s, i) => ({ ...s, from: AWAY, faint: 0, wait: (swapping ? 90 : 0) + i * 80, ms: 300 })),
    ...off,
  ];
}
