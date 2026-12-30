import type { TrainingGoal } from '@/db/enums';

import type { AiKind } from '../plus-protocol';
import { weeklySets } from '../recommend';
import type { Gear, Years } from './plan';
import { ACROSS, pictures, yours } from './plus';
import { steps, type Step } from './steps';

/**
 * Where every piece of the logo stands on every page. Sixty are on all of them, in the same order from left to right, so
 * a change of page is each going to its next place. Six more are a bar and its fittings.
 */
export const MOVERS = 60;
export const COUNT = 66;
const SHAFT = 60;
const SLEEVE = 61;
const FAR_SLEEVE = 62;
const COLLAR = 63;
const FAR_COLLAR = 64;
/** The plus beside the logo once it's theirs: the one that stands, and the one that lies. */
const [STANDS, LIES] = [64, 65];

/**
 * What a piece is, in the order it's sent to be drawn: its middle, its size, how round it is and how its edge is bevelled,
 * how far it slants, and whether it's cast as a plate; how it's turned; then what it's made of: its colour and how much
 * light that gives, how it takes light, the logo on it, and the light its lines give and how much of it.
 */
export const SIZE = 25;
const SLANT = 8;
export const FINISH = 13;
const MARK = 20;
const LIGHT = 21;

/** What's round the pieces, after them in the same list. */
export const SCENE = COUNT * SIZE;
export const at = {
  /** How they're all turned, in degrees, and about what. */
  lean: SCENE,
  pivot: SCENE + 3,
  /** Where the floor is, and how much of them it shows. */
  floor: SCENE + 6,
  shine: SCENE + 7,
  /** The light on the wall behind: its colour, its middle, and how far it reaches. */
  pool: SCENE + 8,
  poolAt: SCENE + 11,
  /** How much light the logo throws round itself. */
  halo: SCENE + 15,
  /** How much of the pieces is there, how bright the lamps are, and how far the lines' own light spreads. */
  fade: SCENE + 16,
  key: SCENE + 17,
  glow: SCENE + 18,
  /** The lamp behind them, and the logo's two strokes in the accent. */
  lamp: SCENE + 19,
  strokes: SCENE + 22,
  /** The page itself. */
  page: SCENE + 28,
} as const;
export const LENGTH = SCENE + 31;

/** A page, or where they are as the app opens: the logo as the splash screen has it. */
export type Place = Step | 'splash';

type Column = readonly number[];

/** The accent as light: its deep colour and its bright one, as they fall on things and as they shine. */
export type Paint = {
  left: Column;
  right: Column;
  shines: readonly [Column, Column];
  /** It's two colours, from one end of the pieces to the other. */
  blends: boolean;
  /** What it lights the wall with, and the logo's strokes the air round them. */
  pool: Column;
  strokes: Column;
};

/** The answers, as far as the pieces show them. */
export type Shown = {
  goal: TrainingGoal | null;
  years: Years | null;
  gear: Gear | null;
  days: readonly number[];
  /** The day touched last, and today: 0 for Monday. */
  touched: number;
  today: number;
  health: boolean;
  /** How far each of a day's goals is along its row, and which of the messages are wanted: as many of each as there are rows. */
  shares: readonly number[];
  tells: readonly boolean[];
  /** Which of Plus's features is shown, and whether it has done what it does yet. */
  feature: AiKind;
  acts: boolean;
  paint: Paint;
  /** The page as the app opens and as Today has it. Between them it's black. */
  pages: { splash: Column; today: Column };
};

/** What's turned by hand: in marks along the weight's wheel and the height's, and round the ring; and the heart's beat. */
export type Turned = { weight: number; height: number; protein: number; beat: number };
/** Every so many marks one is longer. */
export type Marks = { weight: number; height: number };

/** Where a page's picture is on the screen: its middle, how much larger than drawn it is, how wide what fills the page is, and its rows. */
export type Spot = { x: number; y: number; k: number; wide: number; rows: readonly number[] };

/** How wide the screen the pieces were drawn for is, in points, and how far from it the eye is. On another everything scales. */
export const DRAWN = 402;
export const EYE = 1800;

const RAD = Math.PI / 180;

const clamp = (v: number, least = 0, most = 1) => {
  'worklet';
  return Math.min(most, Math.max(least, v));
};
const lerp = (a: number, b: number, t: number) => {
  'worklet';
  return a + (b - a) * t;
};
const near = (v: number, wide: number) => {
  'worklet';
  return Math.exp(-((v / wide) ** 2));
};
/** Which of so many stacks a piece is in. */
const stack = (i: number, stacks: number) => {
  'worklet';
  return Math.floor((i * stacks) / MOVERS);
};

/** What a piece is made of: red, green, blue, glow, metal, rough, coat, and its lines' red, green, blue and how much. */
type Finish = Column;
const finish = (color: Column, metal: number, rough: number, coat: number, glow = 0, line: Column = [0, 0, 0], lit = 0): Finish => {
  'worklet';
  return [color[0], color[1], color[2], glow, metal, rough, coat, line[0], line[1], line[2], lit];
};
const mixed = (a: Finish, b: Finish, t: number): Finish => {
  'worklet';
  return t <= 0 ? a : t >= 1 ? b : a.map((v, i) => v + (b[i] - v) * t);
};
/** As it is where little light gets to it. */
const dimmed = (a: Finish, by: number): Finish => {
  'worklet';
  return [a[0] * by, a[1] * by, a[2] * by, a[3] * by, a[4] * by, a[5], a[6] * by, a[7], a[8], a[9], a[10]];
};

const linear = (hex: string) =>
  [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
/** A colour as it shows, 0 to 1. */
export const plain = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** An accent's colours as the pieces take them: `left` its deep one, `right` its bright one. */
export function paintOf({ left, right, blends = false }: { left: string; right: string; blends?: boolean }): Paint {
  const shining = (hex: string) => {
    const parts = plain(hex);
    const by = Math.min(1.45, 1 / Math.max(...parts));
    return linear('#' + parts.map((v) => Math.round(v * by * 255).toString(16).padStart(2, '0')).join(''));
  };
  const [from, to] = [plain(left), plain(right)];
  const stroke = (t: number) => from.map((v, i) => lerp(v, to[i], blends ? t : 0.3) * 1.15);
  return {
    left: linear(left),
    right: linear(right),
    shines: [shining(left), shining(right)],
    blends,
    pool: from.map((v) => v * 0.23),
    strokes: [...stroke(1 / 3), ...stroke(1)],
  };
}

const GREY = [0.5, 0.5, 0.56];
const BLACK = linear('#101014');
const steel = finish(linear('#DDDFE4'), 1, 0.3, 0);
const nothing = finish([0, 0, 0], 0, 1, 0);
/** What isn't answered, and the same for a mark so thin that it's light all over. */
const dark = finish(BLACK, 0.7, 0.36, 0.45, 0, GREY, 0.16);
const off = finish(linear('#17171B'), 0.7, 0.4, 0.3, 0, GREY, 0.07);
/** The logo's strokes that aren't in the accent, and the plus beside it, which throws its own light. */
const lamp = finish(linear('#FFF8F5'), 0, 0.6, 0.1, 0.97);
const plus = finish(linear('#FFF8F5'), 0, 0.6, 0.1, 0.97, [1, 0.93, 0.92], 0.5);
/** A mark nothing's been said of yet, and one that's quiet beside the ones that something is. */
const pale = finish(BLACK, 0.7, 0.4, 0.3, 0, [0.86, 0.85, 0.9], 0.5);
const hushed = finish(BLACK, 0.7, 0.4, 0.3, 0, [0.6, 0.6, 0.66], 0.24);
const [longMark, mark] = [finish(linear('#E6E7EC'), 0.85, 0.3, 0.2, 0.1), finish(linear('#9A9BA4'), 0.9, 0.36, 0, 0.03)];
const [longLine, line] = [finish(linear('#F2F2F5'), 0.1, 0.5, 0.1, 0.34), finish(linear('#B9BAC4'), 0.1, 0.5, 0, 0.1)];
const [slab, slabOff] = [finish(linear('#4B4449'), 0, 0.74, 0.06, 0.42), finish(linear('#1B1B1F'), 0, 0.8, 0.03, 0.3)];
const written = finish([1, 1, 1], 0, 0.5, 0.2, 0.75);
const [rim, rimNow, day] = [
  finish(linear('#3A3A42'), 0.4, 0.42, 0.3, 0.1),
  finish(linear('#6A6A76'), 0.4, 0.42, 0.3, 0.12),
  finish(linear('#2B2B32'), 0.4, 0.42, 0.3, 0.12),
];

const shineAt = ({ shines, blends }: Paint, t: number): Column => {
  'worklet';
  const [a, b] = shines;
  return blends ? [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)] : a;
};
/** A black piece with lines of the accent's light, `t` of the way along. */
const lit = (paint: Paint, t: number, glow = 0.1): Finish => {
  'worklet';
  return finish(BLACK, 0.7, 0.34, 0.5, 0, shineAt(paint, t), Math.min(1, 0.56 + glow * 1.4));
};
/** One with white ones, as the heart's. */
const white = (on: number): Finish => {
  'worklet';
  return finish(BLACK, 0.7, 0.34, 0.5, 0, [1, 0.96, 0.95], 0.42 + on * 0.58);
};

/** The logo's strokes, in its own units from its middle: where, how tall, which way each leans, and whether it's in the accent. */
export const LOGO = 1656.25;
const strokes: Column[] = [
  [-546.875, 0, 1000, -0.25, 0],
  [-171.875, 125, 750, 0.25, 1],
  [171.875, 125, 750, -0.25, 0],
  [546.875, 0, 1000, 0.25, 1],
];

/** How large the wheels are, and how far round one mark is from the next. The height's is on its side: a ruler, with hardly a bend. */
export const wheels = {
  weight: { r: 180, step: 3 * RAD },
  height: { r: 430, step: 1.12 * RAD },
} as const;
/** How far from the ring's middle its marks start. */
export const RING = 124;

/** How much is on the bar for each. */
const plates: Record<Years, number> = { new: 1, some: 2, long: 4 };

/** Puts every piece in its place on a page, and what's round them, in `out`. */
export function lay(out: Float32Array, place: Place, shown: Shown, turned: Turned, marks: Marks, spot: Spot) {
  'worklet';
  const { x: X, y: Y, k, wide, rows } = spot;
  const { paint } = shown;

  const put = (
    i: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    corner: number,
    bevel: number,
    made: Finish,
    rx = 0,
    ry = 0,
    rz = 0,
    cast = 0,
  ) => {
    const to = i * SIZE;
    out[to] = X + x * k;
    out[to + 1] = Y + y * k;
    out[to + 2] = z * k;
    out[to + 3] = w * k;
    out[to + 4] = h * k;
    out[to + 5] = d * k;
    out[to + 6] = corner * k;
    out[to + 7] = bevel * k;
    out[to + SLANT] = 0;
    out[to + 9] = cast;
    out[to + 10] = rx * RAD;
    out[to + 11] = ry * RAD;
    out[to + 12] = rz * RAD;
    for (let j = 0; j < 7; j++) out[to + FINISH + j] = made[j];
    out[to + MARK] = 0;
    for (let j = 0; j < 4; j++) out[to + LIGHT + j] = made[7 + j];
  };
  /** A rod along the page, a plate on it, and a rod out of sight, drawn in to nothing along itself. */
  const rod = (i: number, x: number, y: number, z: number, long: number, thick: number, bevel = 1.5) =>
    put(i, x, y, z, long, thick, thick, thick / 2, bevel, steel);
  const plate = (i: number, x: number, y: number, z: number, thick: number, r: number, made: Finish, bevel = 5, cast = 1) =>
    put(i, x, y, z, thick, r * 2, r * 2, r, bevel, made, 0, 0, 0, cast);
  const hide = (i: number, y = 0) => put(i, 0, y, -60, 0.01, 5, 5, 2.5, 0.01, nothing);
  const round3 = (key: number, a: number, b: number, c: number) => {
    out[key] = a;
    out[key + 1] = b;
    out[key + 2] = c;
  };
  const pool = (x: number, y: number, w: number, h: number, much: number) => {
    out[at.poolAt] = X + x * k;
    out[at.poolAt + 1] = Y + y * k;
    out[at.poolAt + 2] = w * k;
    out[at.poolAt + 3] = h * k;
    for (let j = 0; j < 3; j++) out[at.pool + j] = paint.pool[j] * much;
  };
  const lean = (x: number, y: number, z: number, px = 0, py = 0) => {
    round3(at.lean, x, y, z);
    round3(at.pivot, X + px * k, Y + py * k, 0);
  };
  const ground = (y: number, shine: number) => {
    out[at.floor] = Y + y * k;
    out[at.shine] = shine;
  };
  const logo = (size: number, deep: number, from = 0) => {
    const by = size / LOGO;
    for (let i = 0; i < MOVERS; i++) {
      const n = stack(i, 4);
      const [x, y, tall, slant, accent] = strokes[n];
      const made = accent ? finish(shineAt(paint, n / 3), 0, 0.6, 0.12, 1) : lamp;
      put(i, from + x * by, y * by, n * 5 * deep, 312.5 * by, tall * by, 16 * deep, 30 * by, 30 * by, made);
      out[i * SIZE + SLANT] = slant;
    }
  };

  for (let i = MOVERS; i < COUNT; i++) hide(i);
  lean(0, 0, 0);
  ground(120, 0);
  pool(0, 0, 260, 300, 1);
  out[at.halo] = 0;
  out[at.fade] = 1;
  out[at.key] = 1;
  out[at.glow] = 1;
  round3(at.page, 0, 0, 0);
  round3(at.lamp, paint.right[0], paint.right[1], paint.right[2]);
  for (let j = 0; j < 6; j++) out[at.strokes + j] = paint.strokes[j];

  switch (place) {
    case 'splash': {
      // All of it white on the splash screen's own colour, and flat: nothing falls on it, and there's no floor.
      logo(spot.wide, 0);
      for (let i = 0; i < MOVERS; i++) {
        for (let j = 0; j < 4; j++) out[i * SIZE + FINISH + j] = 1;
        for (let j = 4; j < 7; j++) out[i * SIZE + FINISH + j] = 0;
      }
      pool(0, 0, 260, 300, 0);
      out[at.key] = 0;
      round3(at.page, shown.pages.splash[0], shown.pages.splash[1], shown.pages.splash[2]);
      return;
    }

    case 'welcome': {
      logo(292, 1);
      ground(90, 0.62);
      pool(0, 174, 330, 210, 1.5);
      out[at.halo] = 1;
      return;
    }

    case 'goal': {
      const { goal } = shown;
      const n = goal ? weeklySets[goal] : 12;
      const across = 326;
      const each = across / n;
      for (let i = 0; i < MOVERS; i++) {
        const c = stack(i, n);
        const t = (c + 0.5) / n;
        const [w, h] =
          goal === 'muscle'
            ? [each - 4, 92 + 120 * Math.sin(Math.PI * t) ** 1.25]
            : goal === 'strength'
              ? [each - 12, 48 + 184 * t ** 1.35]
              : goal === 'lean'
                ? [each - 17, 206 - 132 * t ** 0.8]
                : goal === 'fitness'
                  ? [each - 22, 138]
                  : [each - 9, 128];
        put(i, each * (c + 0.5) - across / 2, -h / 2, 0, w, h, Math.max(18, w), 5, 5, goal ? lit(paint, t) : dark);
      }
      lean(0, -17, 0, 0, -92);
      ground(1, 0.42);
      pool(0, -72, 250, 220, goal ? 1.15 : 0.7);
      return;
    }

    case 'years': {
      const n = plates[shown.years ?? 'new'];
      const [thick, step, from] = [28, 31, -25];
      for (let i = 0; i < MOVERS; i++) {
        const c = stack(i, n);
        plate(i, from + c * step + thick / 2, 0, 0, thick, 106, shown.years ? lit(paint, n === 1 ? 0.4 : c / (n - 1)) : dark);
        out[i * SIZE + MARK] = c === n - 1 ? 1 : 0;
      }
      const end = from + n * step + 62;
      rod(SHAFT, from - 400, 0, 0, 800, 13);
      rod(SLEEVE, (from - 2 + end) / 2, 0, 0, end - from + 2, 24, 3);
      plate(COLLAR, from - 9, 0, 0, 14, 21, steel, 3, 0);
      lean(7, -43, 0, from + 38, 0);
      pool(14, -2, 230, 230, shown.years ? 1.2 : 0.55);
      return;
    }

    case 'gear': {
      const { gear } = shown;
      if (gear === 'dumbbells') {
        // A pair, one behind the other.
        for (let i = 0; i < MOVERS; i++) {
          const c = stack(i, 12);
          const first = c < 6;
          const p = c % 6;
          const ring = p < 3 ? 2 - p : p - 3;
          const along = (p < 3 ? -1 : 1) * (58 + ring * 23);
          plate(i, (first ? -59 : 51) + along, first ? -42 : 38, first ? -70 : 60, 21, ring === 2 ? 49 : 60, lit(paint, c / 11), 4, ring === 2 ? 0.9 : 1);
        }
        rod(SHAFT, -59, -42, -70, 232, 22, 4);
        rod(SLEEVE, 51, 38, 60, 232, 22, 4);
        lean(13, -40, 0);
        pool(0, 2, 230, 230, 1.15);
        return;
      }
      if (gear === 'none') {
        // A mat, not yet unrolled all the way: as much of its length in each piece.
        const cloth = [...lit(paint, 0.2)];
        cloth[5] = 0.6;
        cloth[6] = 0.15;
        const turns = 5.5 * Math.PI;
        const [inside, grows, rolled, back, foot] = [11, 9.2 / (2 * Math.PI), 41, -86, 54];
        const middle = foot - (inside + grows * turns);
        const length = inside * turns + (grows * turns * turns) / 2;
        for (let i = 0; i < MOVERS; i++) {
          if (i < rolled) {
            const so = (length * (i + 0.5)) / rolled;
            const a = (-inside + Math.sqrt(inside * inside + 2 * grows * so)) / grows;
            const r = inside + grows * a;
            const turn = Math.PI + (turns - a);
            put(i, 0, middle - r * Math.cos(turn), back + r * Math.sin(turn), 212, (length / rolled) * 1.22, 6.4, 2, 2, cloth, Math.atan2(-Math.cos(turn), Math.sin(turn)) / RAD);
          } else put(i, 0, foot, back + (i - rolled + 0.5) * 11.6, 212, 13.4, 6.4, 2, 2, cloth, 90);
        }
        lean(27, -31, 0, 0, 12);
        pool(0, 12, 240, 230, 1.15);
        return;
      }
      // The whole bar, loaded at both ends.
      for (let i = 0; i < MOVERS; i++) {
        const c = stack(i, 6);
        const ring = c < 3 ? 2 - c : c - 3;
        plate(i, (c < 3 ? -1 : 1) * (176 + ring * 23), 0, 0, 21, ring === 2 ? 61 : 80, gear ? lit(paint, c / 5) : dark, 4);
      }
      rod(SHAFT, 0, 0, 0, 330, 10);
      rod(SLEEVE, 221, 0, 0, 122, 18, 2.5);
      rod(FAR_SLEEVE, -221, 0, 0, 122, 18, 2.5);
      plate(COLLAR, 158, 0, 0, 10, 15, steel, 2.5, 0);
      plate(FAR_COLLAR, -158, 0, 0, 10, 15, steel, 2.5, 0);
      lean(10, -58, 0, 4, 0);
      pool(14, 2, 240, 220, gear ? 1.2 : 0.55);
      return;
    }

    case 'days': {
      // A plate a day along the page, and only a collar on the days off.
      const each = wide / 7;
      for (let i = 0; i < MOVERS; i++) {
        const c = stack(i, 7);
        const x = (each * (c - 3)) / k;
        if (shown.days.includes(c)) plate(i, x, 0, 0, 30, 76, lit(paint, c / 6, shown.touched === c ? 0.34 : 0.1), 6);
        else plate(i, x, 0, 0, 15, 21, steel, 3.5, 0);
      }
      rod(SHAFT, 0, 0, 0, (wide * 2) / k, 13);
      pool(0, 2, 270, 190, 1.1);
      return;
    }

    case 'health': {
      const { beat } = turned;
      const size = 66 * (1 + beat * 0.05);
      const made = white((shown.health ? 0.6 : 0) + beat * 0.4);
      for (let i = 0; i < MOVERS; i++) {
        // The heart's top and foot, from -2 to 2 across.
        const x = ((stack(i, 30) + 0.5) / 30) * 4 - 2;
        const on = Math.abs(x * 0.96);
        const top = Math.sqrt(Math.max(0, 1 - (on - 1) ** 2));
        const foot = -2.9 * Math.sqrt(Math.max(0, 1 - Math.sqrt(on / 2)));
        put(i, x * size, (-(top + foot) / 2) * size, beat * 26, 4.4, Math.max(4.4, (top - foot) * 66 + 1.5) * (1 + beat * 0.05), 4.4, 2.2, 2.2, made);
      }
      lean(0, -20, 0, 0, 62);
      pool(0, 68, 240, 250, 1 + beat * 1.2);
      return;
    }

    case 'weight':
    case 'height': {
      // Fins round a wheel, the one in front the longest. It's the same wheel for both, turned on its side.
      const tall = place === 'height';
      const on = turned[place];
      const every = marks[place];
      const { r, step } = wheels[place];
      const front = lit(paint, 0.6, 1);
      for (let i = 0; i < MOVERS; i++) {
        let away = (((i - 30 - on) % MOVERS) + MOVERS) % MOVERS;
        if (away >= 30) away -= MOVERS;
        const a = away * step;
        const n = Math.round(on + away);
        const first = near(away, 0.62);
        const long = ((n % every) + every) % every === 0;
        const seen = tall ? clamp((29.5 - Math.abs(away)) / 13) : clamp((Math.cos(a) - 0.04) / 0.5);
        // The height's front one is as long on every mark, and ends short of the number beside it.
        const length = tall
          ? (long ? 112 - 54 * first : 58) + near(away, 2.6) * 24 + first * 190
          : ((long ? 178 : 124) + near(away, 3.2) * 22 + first * 60) * (0.55 + 0.45 * seen);
        const made = tall ? (long ? longLine : line) : long ? longMark : mark;
        put(
          i,
          Math.sin(a) * r,
          0,
          (Math.cos(a) - 1) * r + first * 14,
          3.2 + first * 2.6,
          length,
          tall ? 7 : 22,
          1.6,
          1.6,
          mixed(dimmed(made, 0.04 + 0.96 * seen), front, first),
          0,
          a / RAD,
        );
      }
      lean(0, 0, tall ? 90 : 0);
      ground(134, tall ? 0 : 0.42);
      pool(0, 0, 250, 210, 1.05);
      out[at.key] = 1.1;
      return;
    }

    case 'protein': {
      for (let i = 0; i < MOVERS; i++) {
        const turn = i * 6 + 3;
        const on = clamp(turned.protein - i);
        const long = 24 + 14 * on;
        const r = RING + long / 2 - 12;
        put(i, Math.sin(turn * RAD) * r, -Math.cos(turn * RAD) * r, on * 10, 6.5, long, 12, 3.2, 3.2, mixed(off, lit(paint, i / 59, 0.35), on), 0, 0, 180 * Math.round(turn / 180) - turn);
      }
      pool(0, 0, 230, 230, 1.1);
      return;
    }

    case 'daily': {
      const each = MOVERS / rows.length;
      const step = (wide - 10) / (each - 1);
      for (let i = 0; i < MOVERS; i++) {
        const [row, c] = [Math.floor(i / each), i % each];
        const on = clamp(shown.shares[row] * each - c);
        put(i, (step * (c - (each - 1) / 2)) / k, (rows[row] - Y) / k, on * 8, 5.8, 20 + 18 * on, 7, 2.9, 2.9, mixed(off, lit(paint, c / (each - 1), 0.3), on));
      }
      pool(0, -28, 300, 330, 0.85);
      return;
    }

    case 'tells': {
      for (let i = 0; i < MOVERS; i++) {
        const row = stack(i, rows.length);
        const on = shown.tells[row];
        put(i, 0, (rows[row] - Y) / k, on ? 0 : -46, wide / k, 100, 50, 25, 25, on ? slab : slabOff);
      }
      pool(0, -20, 320, 300, 1.35);
      out[at.key] = 0.5;
      return;
    }

    case 'color': {
      logo(268, 1);
      ground(83, 0.45);
      pool(0, 56, 300, 240, 1.3);
      out[at.halo] = 0.9;
      return;
    }

    case 'signin':
    case 'save':
    case 'back': {
      logo(214, 0.7);
      ground(67, 0.4);
      pool(0, 34, 280, 240, 1.25);
      out[at.halo] = 0.75;
      return;
    }

    case 'plus': {
      const { feature, acts } = shown;
      /** Where something drawn so far from the page's middle is on this one. */
      const along = (x: number) => (x * wide) / ACROSS / k;
      /** A mark, for a set. */
      const set = (i: number, x: number, y: number, z: number, w: number, h: number, d: number, made: Finish) =>
        put(i, x, y, z, w, h, d, w / 2, w / 2, made);
      pool(0, -4, 270, 190, 0.9);
      switch (feature) {
        case 'program': {
          // The days they train: a row for each exercise, a mark for each of its sets. A rest day is a low line.
          const { top, step, work } = pictures.program;
          const { days } = shown;
          const n = days.length;
          const [sets, lifts] = work[n - 1];
          const each = ACROSS / 7;
          for (let i = 0; i < MOVERS; i++) {
            const c = stack(i, n);
            const nth = (i - Math.ceil((c * MOVERS) / n)) % (sets * lifts);
            const lift = Math.floor(nth / sets);
            const x = along(each * (days[c] - 3)) + ((nth % sets) - (sets - 1) / 2) * (sets === 4 ? 9 : 11);
            set(i, x, top + (lift + (5 - lifts) / 2) * step, 0, 5.4, 13, 7, lit(paint, n === 1 ? 0.4 : c / (n - 1), 0.36 - lift * 0.1));
          }
          let spare = SHAFT;
          for (let c = 0; c < 7; c++) if (!days.includes(c)) put(spare++, along(each * (c - 3)), top + 2 * step, 0, 22, 4, 4, 2, 2, off);
          return;
        }
        case 'workout': {
          const { foot, bar, bars, short } = pictures.workout;
          for (let i = 0; i < MOVERS; i++) {
            const c = stack(i, bars.length);
            const { x, tall, exercise } = bars[c];
            const on = acts && exercise === short;
            const made = on ? lit(paint, 0.75, 0.5) : acts ? hushed : lit(paint, c / (bars.length - 1), 0.36);
            put(i, along(x), foot - tall / 2, on ? 14 : 0, bar, tall, bar, 3.4, 3.4, made);
          }
          return;
        }
        case 'photo': {
          const { corners, marks } = pictures.photo;
          const { x, top, foot, arm, thick } = corners;
          for (let i = 0; i < MOVERS; i++) {
            const c = stack(i, 8);
            // One stays for each arm of the camera's corners, and the rest go to what it read.
            if (!acts || i === Math.ceil((c * MOVERS) / 8)) {
              const [right, low, up] = [Math.floor(c / 2) % 2, Math.floor(c / 4), c % 2];
              const [cx, cy] = [along(right ? x : -x), low ? foot : top];
              const [w, h] = up ? [thick, arm] : [arm, thick];
              put(
                i,
                up ? cx : cx + (right ? -arm : arm) / 2,
                up ? cy + (low ? -arm : arm) / 2 : cy,
                0,
                w,
                h,
                thick,
                thick / 2,
                thick / 2,
                lit(paint, right, acts ? 0 : 0.45),
              );
            } else {
              const its = marks[(i * 7) % marks.length];
              set(i, along(its.x), its.y, 6, 5.8, 17, 8, lit(paint, (its.x - marks[0].x) / 60, 0.4));
            }
          }
          return;
        }
        case 'review': {
          // The week's sets for each muscle. The one that has too few gets two more, and the last pieces lie in others.
          const { top, step, x, wide: apart, short, more, rows: muscles } = pictures.review;
          let i = 0;
          for (let row = 0; row < muscles.length; row++) {
            const { sets } = muscles[row];
            const its = row === short;
            for (let nth = 0; nth < sets + (its ? more : 0); nth++) {
              const added = nth >= sets;
              const made = its ? lit(paint, added ? 1 : 0.5, acts ? 0.44 : 0.1) : acts ? hushed : pale;
              if (added && !acts) put(i++, along(x + nth * apart), top + row * step, 0, 0.01, 5, 5, 2.5, 0.01, made);
              else set(i++, along(x + nth * apart), top + row * step, its && acts ? 8 : 0, 5.8, its && acts ? 20 : 15, 8, made);
            }
          }
          for (let n = 0; i < MOVERS; i++, n++) {
            const row = n % muscles.length;
            const made = row === short ? lit(paint, 0.5, acts ? 0.44 : 0.1) : acts ? hushed : pale;
            set(i, along(x + (n % 6) * apart), top + row * step, 0, 3, 8, 4, made);
          }
          return;
        }
        case 'paste': {
          const { type, words, days, marks } = pictures.paste;
          for (let i = 0; i < MOVERS; i++) {
            if (acts) {
              const c = i % 27;
              const day = Math.floor(c / 9);
              const x = days[day].x + marks.x + (c % 3) * marks.wide;
              set(i, along(x), marks.top + Math.floor((c % 9) / 3) * marks.step, 4, 5.6, 15, 7, lit(paint, day / 2, 0.36));
            } else {
              const { row, from, length } = words[stack(i, words.length)];
              const long = length * type.letter;
              const y = type.top + row * type.line + type.size * 1.5;
              put(i, along(-ACROSS / 2) + from * type.letter + long / 2, y, 0, long, 3, 4, 1.7, 1.7, lit(paint, row / 4, 0.2));
            }
          }
          return;
        }
      }
      return;
    }

    case 'yours': {
      const { logo: theirs, plus: beside } = yours;
      logo(theirs.wide, 0.8, theirs.x);
      put(STANDS, beside.x, beside.y, 6, beside.thick, beside.long, 12, 3, 3, plus);
      put(LIES, beside.x, beside.y, 0, beside.long, beside.thick, 12, 3, 3, plus);
      ground(60, 0.45);
      pool(0, 60, 320, 230, 1.3);
      out[at.halo] = 0.85;
      return;
    }

    case 'name': {
      // One thin line, in as many lengths as there are pieces, for the letters to stand on.
      const step = (wide - 6) / 59;
      for (let i = 0; i < MOVERS; i++) put(i, (step * (i - 29.5)) / k, 0, 0, (step + 3.1) / k, 4, 4, 2, 1, written);
      pool(0, 0, 280, 150, 1.2);
      return;
    }

    case 'today': {
      // The week along the foot of Today: a rim for a workout to come, whole for a rest day.
      const each = wide / 6;
      for (let i = 0; i < MOVERS; i++) {
        const c = stack(i, 7);
        const inner = i - Math.floor((c * MOVERS) / 7 + 0.999) >= 4;
        const on = shown.days.includes(c);
        const r = inner ? (on ? 18.2 : 17) : 20.5;
        const made = inner ? (on ? nothing : day) : !on ? rim : c === shown.today ? lit(paint, 0.3, 0.9) : rimNow;
        put(i, (each * (c - 3)) / k, 0, inner ? 5 : 0, 4, r * 2, r * 2, r, 1.6, made, 0, 90, 0);
      }
      pool(0, -320, 300, 260, 0.25);
      const [red, green, blue] = shown.pages.today;
      round3(at.page, red, green, blue);
      // By day Today has rims of its own: these go out as the light comes on.
      if (red > 0.5) out[at.fade] = 0;
      return;
    }
  }
}

const logos: readonly Place[] = ['splash', 'welcome', 'signin', 'color', 'save', 'back'];

/** How long after the first a piece sets off for a page, 0 to 1. */
function going(to: Place, i: number): number {
  'worklet';
  const across = i / 59;
  const out = Math.abs(i - 29.5) / 29.5;
  const within = (stacks: number) => {
    const c = stack(i, stacks);
    return (c / (stacks - 1)) * 0.6 + (((i * stacks) / MOVERS) % 1) * 0.4;
  };
  switch (to) {
    case 'goal':
    case 'plus':
    case 'yours':
    case 'name':
      return within(4);
    case 'years':
    case 'protein':
    case 'daily':
    case 'today':
      return across;
    case 'gear':
    case 'health':
      return 1 - out;
    case 'tells':
    case 'color':
      return within(3);
    default:
      return out;
  }
}

/** What's not one of the movers comes and goes early on. */
export const SOON = 0.12;

/** The same from one page to another. On the way back the last is first. */
export function waitOf(from: Place, to: Place, i: number): number {
  'worklet';
  // The plus comes out from behind the logo, once that's nearly there.
  if (i >= MOVERS) return to === 'yours' ? 1 : SOON;
  const wheel = (place: Place) => place === 'weight' || place === 'height';
  if ((logos.includes(from) && logos.includes(to)) || (wheel(from) && wheel(to))) return 0;
  const [left, next] = [steps.indexOf(from as Step), steps.indexOf(to as Step)];
  return next < left && from !== 'back' ? 1 - going(from, i) : going(to, i);
}
