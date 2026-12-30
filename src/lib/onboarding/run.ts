import { advance, eases, FADES, goes, newMove, put, setOff, TAKES, type Move } from './change';
import { hold, newCounter, roll, say, type Counter } from './counter';
import { lay, MOVERS, SOON, waitOf, type Marks, type Place, type Shown, type Spot, type Turned } from './pieces';
import { spin } from './wheel';

/**
 * Everything on the pages that moves, on one clock: the change from one to the next, the pieces and the number in it,
 * and what a hand turns. It lives on the animation thread, where it's changed in place, a frame at a time.
 */

export type Dial = 'weight' | 'height' | 'protein';
/** The first mark on each and the last. */
export type Ends = Record<Dial, { least: number; most: number }>;

/** What a number is read in. */
export type Read = 'kg' | 'lb' | 'cm' | 'ft' | 'g';
/** The large number: what's turned under it, or else what it says; and what it counts, on a line or two beside it. */
export type Figure = { dial: Dial | null; text: string; beside: string };

/** A page as it stands: where its picture is, what that shows, its number, and what's turned on it is read in. */
export type Show = { place: Place; spot: Spot; shown: Shown; marks: Marks; ends: Ends; figure: Figure; read: Read };

export type Run = {
  move: Move;
  counter: Counter;
  /** What's beside it now, and what was, and how far the one is through taking the other's place. */
  beside: { was: string; is: string; t: number };
  /** The page they're on or going to, and the one they came from. */
  show: Show;
  was: Show;
  turned: Turned;
  /** The change of page: how far through it is, over how long, which way it goes, and how much of the last one's words was there as it began. */
  changing: boolean;
  p: number;
  takes: number;
  way: 1 | -1;
  base: number;
  /** The pieces are in it. An answer given on the way sends them off on their own. */
  together: boolean;
  /** A finger has it, and says how far through it is. */
  held: boolean;
  /** What turns by itself, what still runs on from a hand, and how long the heart has been at its beat. */
  turning: { dial: Dial; from: number; to: number; t: number; takes: number } | null;
  spinning: { dial: Dial; speed: number } | null;
  beating: number | null;
  /** Something's been turned since the last frame. */
  touched: boolean;
  /** What's turned was put between two marks, and says so. */
  exact: boolean;
  /** Less motion: pages fade, and what's turned is there at once. */
  still: boolean;
};

/** What a frame changed, for whoever draws it. */
export type Told = {
  pieces: boolean;
  words: boolean;
  number: boolean;
  /** What's been turned, and whether a hand did it; and what came to rest. */
  dial: Dial | null;
  byHand: boolean;
  rested: Dial | null;
  /** Nothing's moving any more, after something did. */
  settled: boolean;
};

const clamp = (v: number) => {
  'worklet';
  return Math.min(1, Math.max(0, v));
};
/** How much of a page's words is there so far through a change: the last one's, and the next one's. */
export const leaves = (p: number) => {
  'worklet';
  return 1 - eases(clamp(p / 0.32));
};
export const comes = (p: number) => {
  'worklet';
  return eases(clamp((p - 0.4) / 0.55));
};
/** From here on the number is the next page's. */
const TELLS = 0.3;
/** How long the words beside it take to change, in ms. */
const RENAMES = 260;
/** The heart's beat: two strokes, and it's over by here. */
const BEATS = 900;
const beatAt = (t: number) => {
  'worklet';
  return Math.exp(-(((t - 130) / 90) ** 2)) + 0.6 * Math.exp(-(((t - 390) / 110) ** 2));
};

/** The number a dial is at, as it's written. Weight's marks are half a kilogram or a pound, height's a centimetre or an inch, and protein's five grams. */
export function writtenAt(dial: Dial, at: number, read: Read, exact = false): string {
  'worklet';
  const mark = exact ? at : Math.round(at);
  if (dial === 'protein') return String(Math.round(mark * 5));
  if (dial === 'weight') {
    const value = read === 'kg' ? mark / 2 : mark;
    const tenths = Math.round(value * 10) / 10;
    return read === 'kg' || tenths % 1 !== 0 ? tenths.toFixed(1) : String(tenths);
  }
  const whole = Math.round(mark);
  return read === 'cm' ? String(whole) : `${Math.floor(whole / 12)}′${whole % 12}″`;
}
const textOf = ({ figure: { dial, text }, read }: Show, turned: Turned, exact: boolean) => {
  'worklet';
  return dial === null ? text : writtenAt(dial, turned[dial], read, exact);
};

const place = ({ move, show, turned }: Run) => {
  'worklet';
  lay(move.goal, show.place, show.shown, turned, show.marks, show.spot);
};

/** On a page, with nothing moving. */
export function newRun(show: Show, turned: Turned, still: boolean): Run {
  'worklet';
  const run: Run = {
    move: newMove(),
    counter: newCounter(),
    beside: { was: '', is: '', t: 1 },
    show,
    was: show,
    turned: { ...turned },
    changing: false,
    p: 1,
    takes: TAKES.page,
    way: 1,
    base: 1,
    together: false,
    held: false,
    turning: null,
    spinning: null,
    beating: null,
    touched: false,
    exact: false,
    still,
  };
  place(run);
  put(run.move);
  return run;
}

/** What still turned by itself is on its mark at once. */
export function rest(run: Run) {
  'worklet';
  const { turning, spinning, turned } = run;
  if (turning) turned[turning.dial] = turning.to;
  if (spinning) turned[spinning.dial] = Math.round(turned[spinning.dial]);
  run.turning = run.spinning = null;
}

/** On to another page, from wherever everything is now, with what's turned there on this. `held`, a finger takes it there. */
export function turnPage(run: Run, show: Show, held = false, turned?: Partial<Turned>) {
  'worklet';
  // One that was on its way back has the page it was going back to behind it.
  const back = run.changing && run.way < 0;
  run.base = !run.changing ? 1 : back ? run.base * leaves(run.p) : comes(run.p);
  run.was = back ? run.was : run.show;
  rest(run);
  if (turned) {
    Object.assign(run.turned, turned);
    run.exact = true;
  }
  run.show = show;
  run.p = 0;
  run.way = 1;
  run.takes = run.still ? FADES : TAKES.page;
  run.changing = true;
  run.together = true;
  run.held = held;
  const [from, to] = [run.was.place, show.place];
  place(run);
  setOff(run.move, 'page', run.takes, (i) => waitOf(from, to, i), run.still);
}

/** How far a finger has taken it, and that it's let go, on or back. */
export function pull(run: Run, p: number) {
  'worklet';
  if (run.held) run.p = clamp(p);
}
export function letGo(run: Run, on: boolean) {
  'worklet';
  if (!run.held) return;
  run.held = false;
  run.way = on ? 1 : -1;
}

/** The same page with another answer: the pieces go to where that has them, over `takes` ms, or are there at once. */
export function answer(run: Run, show: Show, takes: number, turned?: Partial<Turned>) {
  'worklet';
  if (turned) {
    rest(run);
    Object.assign(run.turned, turned);
    run.exact = false;
  }
  run.show = show;
  place(run);
  run.together = false;
  if (takes === 0 || run.still) {
    put(run.move);
    run.touched = true;
  } else setOff(run.move, show.place === 'plus' ? 'picture' : 'answer', takes, (i) => (i < MOVERS ? (i / 59) * 0.8 : SOON));
}

/** Only what it says is another: nothing has to go anywhere. */
export function restate(run: Run, show: Show) {
  'worklet';
  run.show = show;
}

/** A hand has turned it so far, or let go of it at this speed, in marks a ms. */
export function turnBy(run: Run, dial: Dial, at: number) {
  'worklet';
  const { least, most } = run.show.ends[dial];
  run.turning = run.spinning = null;
  run.turned[dial] = Math.min(most, Math.max(least, at));
  run.exact = false;
  run.touched = true;
}
export function release(run: Run, dial: Dial, speed: number) {
  'worklet';
  run.turning = null;
  run.spinning = { dial, speed: run.still ? 0 : speed };
}
/** It's there at once, between two marks if need be. */
export function putOn(run: Run, dial: Dial, at: number) {
  'worklet';
  turnBy(run, dial, at);
  run.exact = true;
}
/** It turns there by itself, once `wait` ms have gone by. */
export function turnTo(run: Run, dial: Dial, to: number, wait: number, takes: number) {
  'worklet';
  run.spinning = null;
  run.exact = true;
  if (run.still) return putOn(run, dial, to);
  run.turning = { dial, from: run.turned[dial], to, t: -wait, takes };
}

export function beat(run: Run) {
  'worklet';
  if (!run.still) run.beating = 0;
}

/** Everything `ms` further on. */
export function tick(run: Run, ms: number): Told {
  'worklet';
  const { move, turned, turning, spinning } = run;
  const told: Told = { pieces: false, words: false, number: false, dial: null, byHand: false, rested: null, settled: false };
  const before = run.changing || move.on;

  if (turning) {
    turning.t += ms;
    if (turning.t > 0) {
      turned[turning.dial] = turning.from + (turning.to - turning.from) * goes(turning.t / turning.takes);
      told.dial = turning.dial;
    }
    if (turning.t >= turning.takes) {
      run.turning = null;
      told.rested = turning.dial;
    }
  } else if (spinning) {
    const { dial, speed } = spinning;
    const { least, most } = run.show.ends[dial];
    const next = spin({ at: turned[dial], speed }, ms, least, most);
    turned[dial] = next.at;
    told.dial = dial;
    told.byHand = true;
    if (next.on) spinning.speed = next.speed;
    else {
      run.spinning = null;
      told.rested = dial;
    }
  } else if (run.touched) {
    told.dial = run.show.figure.dial;
    told.byHand = true;
  }
  if (run.beating !== null) {
    run.beating += ms;
    turned.beat = run.beating < BEATS ? beatAt(run.beating) : 0;
    if (run.beating >= BEATS) run.beating = null;
    run.touched = true;
  }
  const again = run.touched || told.dial !== null;
  run.touched = false;

  if (run.changing) {
    told.words = true;
    if (!run.held) {
      run.p = clamp(run.p + (run.way * ms) / run.takes);
      run.changing = run.way > 0 ? run.p < 1 : run.p > 0;
    }
    if (run.together) {
      // They're as far as the page is. What's turned meanwhile, they're on their way to.
      if (again) {
        place(run);
        move.fresh = true;
      }
      move.p = run.p;
      move.way = run.changing ? 0 : run.way;
      advance(move, 0);
      told.pieces = true;
    }
    if (!run.changing && run.way < 0) {
      // Back where it was: they may have been on their way somewhere there.
      run.show = run.was;
      place(run);
      setOff(move, 'answer', TAKES.small, () => 0);
    }
  }
  if (!run.changing || !run.together) {
    if (again) {
      place(run);
      move.fresh = true;
      if (!move.on) put(move);
      told.pieces = true;
    }
    if (move.on && !told.pieces) {
      advance(move, ms);
      told.pieces = true;
    } else if (move.on && again) advance(move, ms);
  }

  const says = run.changing && run.p < TELLS ? run.was : run.show;
  say(run.counter, textOf(says, turned, run.exact));
  const { beside } = run;
  const next = says.figure.beside;
  if (next !== beside.is) run.beside = { was: beside.t < 0.4 ? beside.was : beside.is, is: next, t: 0 };
  const renames = run.beside.t < 1;
  if (renames) run.beside.t = clamp(run.beside.t + ms / RENAMES);
  told.number = roll(run.counter, ms, run.still) || renames;
  // With no number to follow it, it goes as its page's words do.
  const { figure } = run.show;
  if (run.changing && figure.dial === null && figure.text === '') hold(run.counter, run.base * leaves(run.p));
  told.settled = before && !run.changing && !move.on;
  return told;
}
