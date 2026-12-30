import { at, COUNT, FINISH, LENGTH, MOVERS, SCENE, SIZE } from './pieces';

/** How long a change of page takes, an answer, and a small one, in ms; and one of Plus's pictures, and what that then does. */
export const TAKES = { page: 960, answer: 620, small: 380, picture: 820, acts: 780 };
/** With less motion a page's picture goes out and the next one's comes in, in so long. */
export const FADES = 420;
/** How much of that is between the first piece leaving and the last. */
const SPREAD = 0.42;
/** How far a piece comes towards you on its way: what a change of page lifts them by, against an answer and another picture. */
const LIFTS = { page: 74, answer: 14, picture: 46 };

/** A curve from 0 to 1 by its two handles, worked out once: every piece has its own place on it in every frame. */
const STEPS = 128;
function curve(x1: number, y1: number, x2: number, y2: number): number[] {
  const along = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  return Array.from({ length: STEPS + 2 }, (_, i) => {
    const x = Math.min(1, i / STEPS);
    let [low, high] = [0, 1];
    for (let n = 0; n < 40; n++) {
      const t = (low + high) / 2;
      if (along(x1, x2, t) < x) low = t;
      else high = t;
    }
    return x === 0 ? 0 : x === 1 ? 1 : along(y1, y2, (low + high) / 2);
  });
}
const [going, easing] = [curve(0.5, 0, 0.12, 1), curve(0.2, 0, 0, 1)];

const read = (from: readonly number[], t: number) => {
  'worklet';
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const i = Math.floor(t * STEPS);
  return from[i] + (from[i + 1] - from[i]) * (t * STEPS - i);
};
/** How far along something is that leaves slowly and settles slowly, and something that leaves at once. */
export const goes = (t: number) => {
  'worklet';
  return read(going, t);
};
export const eases = (t: number) => {
  'worklet';
  return read(easing, t);
};

/** The pieces on their way from one place to another, each in its own time. Everything in it is changed where it is. */
export type Move = {
  /** Where they are, were when they set off, and are going. */
  now: Float32Array;
  left: Float32Array;
  goal: Float32Array;
  /** How long each waits, 0 to 1, how far it comes towards you on its way, and how far along it is. */
  waits: Float32Array;
  lifts: Float32Array;
  far: Float32Array;
  /** How far through it is, 0 to 1, over how long, and which way: 0 while a finger holds it. */
  p: number;
  takes: number;
  way: -1 | 0 | 1;
  /** Nothing travels: the one picture goes out, and the other comes in. */
  still: boolean;
  /** There's somewhere to go. */
  on: boolean;
  /** Where they set off from or are going to has changed since they were last put in place. */
  fresh: boolean;
};

export function newMove(): Move {
  'worklet';
  return {
    now: new Float32Array(LENGTH),
    left: new Float32Array(LENGTH),
    goal: new Float32Array(LENGTH),
    waits: new Float32Array(COUNT),
    lifts: new Float32Array(COUNT),
    far: new Float32Array(COUNT),
    p: 1,
    takes: TAKES.page,
    way: 1,
    still: false,
    on: false,
    fresh: true,
  };
}

/** Everything is where it's going, at once. */
export function put(move: Move) {
  'worklet';
  move.now.set(move.goal);
  move.on = false;
  move.p = 1;
}

/** A piece that stays where it is, and lies in the one before it: they're one thing there, and would cut through each other. */
const oneWith = ({ left, goal }: Move, i: number) => {
  'worklet';
  const [a, b] = [i * SIZE, (i - 1) * SIZE];
  if (i === 0 || Math.hypot(goal[a] - left[a], goal[a + 1] - left[a + 1]) > 0.01) return false;
  for (let j = 0; j < FINISH; j++) if (Math.abs(left[a + j] - left[b + j]) > 0.01 || Math.abs(goal[a + j] - goal[b + j]) > 0.01) return false;
  return true;
};

/** From wherever they are now to `goal`, which has just been laid out. */
export function setOff(move: Move, kind: keyof typeof LIFTS, takes: number, wait: (i: number) => number, still = false) {
  'worklet';
  move.left.set(move.now);
  const { waits, lifts } = move;
  for (let i = 0; i < COUNT; i++) {
    const one = i < MOVERS && oneWith(move, i);
    waits[i] = one ? waits[i - 1] : wait(i) * SPREAD;
    lifts[i] = one ? lifts[i - 1] : i < MOVERS ? LIFTS[kind] * (0.5 + ((i * 7) % 10) / 10) : 0;
  }
  move.p = 0;
  move.takes = takes;
  move.way = 1;
  move.still = still;
  move.on = true;
  move.fresh = true;
}

/** Whether they've got there, or back. */
const ended = (move: Move): 'going' | 'there' | 'back' => {
  'worklet';
  const { way, p } = move;
  if ((way > 0 && p < 1) || (way < 0 && p > 0) || way === 0) return 'going';
  move.on = false;
  return way > 0 ? 'there' : 'back';
};

/** Puts them where they are after `ms` more, and says whether they're there: at the end, or back where they set off from. */
export function advance(move: Move, ms: number): 'going' | 'there' | 'back' {
  'worklet';
  if (!move.on) return 'there';
  move.p = Math.min(1, Math.max(0, move.p + (ms * move.way) / move.takes));
  const { now, left, goal, waits, lifts, far, p } = move;
  if (move.still) {
    const there = Math.abs(p * 2 - 1);
    now.set(p < 0.5 ? left : goal);
    now[at.fade] *= there;
    for (let j = 0; j < 3; j++) {
      now[at.pool + j] *= there;
      now[at.page + j] = left[at.page + j] + (goal[at.page + j] - left[at.page + j]) * p;
    }
    return ended(move);
  }
  for (let i = 0; i < COUNT; i++) {
    const e = goes((p - waits[i]) / (1 - SPREAD));
    if (e === far[i] && !move.fresh) continue;
    far[i] = e;
    const from = i * SIZE;
    for (let j = from; j < from + SIZE; j++) now[j] = left[j] + (goal[j] - left[j]) * e;
    if (e < 1) now[from + 2] += Math.sin(Math.PI * e) * lifts[i];
  }
  const e = goes(p);
  for (let j = SCENE; j < LENGTH; j++) now[j] = left[j] + (goal[j] - left[j]) * e;
  move.fresh = false;
  return ended(move);
}
