import { STAGE } from '../one/camera';
import type { Fit } from '../one/scenes';
import { STAGE as WHOLE, WORKOUT } from './turntable';

/** Where the picture starts on the stage, and the foot of what's said under it. */
const HEAD = 118;
const FOOT = 588;
/** From the status bar's foot: the greeting and the line under it. */
const TITLE = 71;
/** The buttons under it all, and the room over and under them. */
export const BUTTON = 64;
const GAP = 12;
/** The first screen ends this far over the tab bar at least. */
const CLEAR = 10;
/** On a short screen the picture gives way this far; past that the page is scrolled. On a wide one it grows this far. */
const LEAST = 0.84;
const MOST = 1.25;

export type TodayFit = {
  fit: Fit;
  /** Where the lines under the picture end, and the buttons start. */
  foot: number;
  buttons: number;
  height: number;
};

/** Fits Today's first screen: `room` is how much of the page is in view over the tab bar, `top` the status bar's height. Its picture runs on past the right side. */
export function fitToday(width: number, room: number, top: number): TodayFit {
  const wide = width / STAGE.width;
  const tall = (room - CLEAR - BUTTON - GAP - top - TITLE) / (FOOT - HEAD);
  const k = Math.min(MOST, Math.max(LEAST * wide, Math.min(wide, tall)));
  const y = top + TITLE - HEAD * k;
  const foot = y + FOOT * k;
  const buttons = foot + GAP;
  return { fit: { k, x: width - STAGE.width * k, y }, foot, buttons, height: buttons + BUTTON + GAP };
}

/** A line under the letters, and what's between those and the first one. */
const LINE = 24;
const OVER_LINES = 42;

/** Where the giant letters' foot is, over so many lines, which are `text` times as large as drawn. */
export const lettersFoot = ({ foot, fit }: TodayFit, lines: number, text: number) => foot - lines * LINE * text - OVER_LINES * fit.k;

/** Between one part of Workout or Profile and the next: the first screen ends as far down as takes the next one out of view. */
export const APART = 72;
const HIDDEN = 6;

/** Workout's, from the status bar's foot: where the body's view starts, and in it, where its head does and the names on its fade end. */
const SEEN = 37;
const CROWN = 61;
const NAMED = 468;
/** The head starts this far down at least, clear of the folders. */
const UNDER_FOLDERS = 92;
/** The names' height, two lines about the chosen one, and Start Empty Workout's; and what's between them and the buttons. */
export const NAME = 54;
const LINES = 48;
export const BARE = 48;
export const UNDER_NAMES = 6;
const OVER_BUTTONS = 22;
const UNDER_BUTTONS = 16;
/** Start Empty Workout ends this far over the tab bar at least, and the body gives way this far for that. */
const OVER_BAR = 14;
const SMALLEST = 0.55;
/** The room a larger phone has left goes to these, up to so much, and the rest under it all. */
const SPARE = { over: { share: 0.3, most: 12 }, under: { share: 0.2, most: 8 } };

export type StandFit = {
  /** Where the body's view is on the page. */
  body: { left: number; top: number; width: number; height: number };
  /** Where the names start; what comes after them follows from there, with this much over the buttons and under them. */
  names: number;
  over: number;
  under: number;
  height: number;
};

/** Fits Workout's first screen, as `fitToday` does Today's. `text` is how much larger than drawn its lines are, and `page` how tall the page is. */
export function fitStand(width: number, room: number, top: number, text: number, page: number): StandFit {
  const wide = width / STAGE.width;
  const rest = UNDER_NAMES + LINES * text + OVER_BUTTONS + BUTTON + UNDER_BUTTONS + BARE;
  const left = room - OVER_BAR - rest - top;
  const tall = Math.min((left - SEEN) / NAMED, (left - UNDER_FOLDERS) / (NAMED - CROWN));
  const k = Math.min(MOST, Math.max(SMALLEST * Math.min(1, wide), Math.min(wide, tall)));
  const seen = top + Math.max(SEEN, UNDER_FOLDERS - CROWN * k);
  const named = seen + NAMED * k;
  const spare = Math.max(0, room - OVER_BAR - named - rest);
  const more = ({ share, most }: { share: number; most: number }) => Math.min(most, spare * share);
  const [over, under] = [more(SPARE.over), more(SPARE.under)];
  return {
    body: { left: (width - WORKOUT.width * k) / 2, top: seen, width: WORKOUT.width * k, height: WORKOUT.height * k },
    names: named - NAME,
    over: OVER_BUTTONS + over,
    under: UNDER_BUTTONS + under,
    height: Math.max(named + rest + over + under + 2 * OVER_BAR, page - APART + HIDDEN),
  };
}

/** Profile's, from the status bar's foot: the foot of its count, the body's own stage, what's said over the muscles, and what's at its feet. */
const COUNT = 150;
/** How tall the count's digits are, which start this far down at least, clear of the name over them. */
const DIGITS = 98.7;
const UNDER_NAME = 40;
const STANDS = { left: 60, top: 71 };
const SAID = 177;
const FEET = 653;
/** Where the disc it stands on ends: on a short screen what's at its feet comes up to that. */
const DISC = 622;
/** How tall what's at the feet is, and the room under it. */
const TOTAL = 48;
const AFTER = 30;
/** The muscles beside the body are still apart when it's this small. */
const LEAST_SELF = 0.72;

export type SelfFit = {
  k: number;
  top: number;
  /** How far what's beside the body stands in from the sides: on a wide screen it stays by it. */
  side: number;
  /** Where the count's digits stand, and the tallest they are. */
  count: number;
  digits: number;
  /** The head's too near them for two lines beside them. */
  low: boolean;
  stands: { left: number; top: number; width: number; height: number };
  said: number;
  feet: number;
  height: number;
};

/** Fits Profile's first screen, as `fitToday` does Today's. `room` is less while a workout's bar floats over the page, which is `page` tall. */
export function fitSelf(width: number, room: number, top: number, page: number): SelfFit {
  const wide = width / STAGE.width;
  const tall = (room - CLEAR - TOTAL - top) / FEET;
  const k = Math.min(MOST, Math.max(LEAST_SELF * Math.min(1, wide), Math.min(wide, tall)));
  const digits = Math.min(DIGITS * k, COUNT * k - UNDER_NAME);
  const feet = top + Math.max(DISC * k, Math.min(FEET * k, room - CLEAR - TOTAL - top));
  return {
    k,
    top,
    side: Math.max(0, (width - STAGE.width * MOST) / 2),
    count: top + COUNT * k,
    digits,
    low: digits < DIGITS * k,
    stands: {
      left: width / 2 + (STANDS.left - STAGE.width / 2) * k,
      top: top + STANDS.top * k,
      width: WHOLE.width * k,
      height: WHOLE.height * k,
    },
    said: top + SAID * k,
    feet,
    height: Math.max(feet + TOTAL + AFTER, page - APART + HIDDEN),
  };
}
