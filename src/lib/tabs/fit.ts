import { STAGE } from '../one/camera';
import type { Fit } from '../one/scenes';
import { STAGE_FOOT } from './line';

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

/** Fits Today's first screen: `room` is how much of the page is in view over the tab bar, `top` the status bar's height. */
export function fitToday(width: number, room: number, top: number): TodayFit {
  const wide = width / STAGE.width;
  const tall = (room - CLEAR - BUTTON - GAP - top - TITLE) / (FOOT - HEAD);
  const k = Math.min(MOST, Math.max(LEAST * wide, Math.min(wide, tall)));
  const y = top + TITLE - HEAD * k;
  const foot = y + FOOT * k;
  const buttons = foot + GAP;
  return { fit: { k, x: (width - STAGE.width * k) / 2, y }, foot, buttons, height: buttons + BUTTON + GAP };
}

/** The head of who's in front is this far down the line's stage, and as far under the status bar's foot. */
const HEADS = 100;
const HEADED = 53;
/** From the line's foot: the names over it, the lines under them, the buttons, and the page's next part. */
const NAMES = -50;
const LINES = 56;
const BUTTONS = 68;
const EMPTY = 138;
const NEXT = 212;
/** Start Empty Workout's height, and a name's. */
export const BARE = 48;
export const NAME = 54;

export type LineFit = {
  fit: Fit;
  /** Where the names start, the lines under them end, the buttons start, and Start Empty Workout does. */
  names: number;
  foot: number;
  buttons: number;
  empty: number;
  height: number;
};

/** Fits Workout's first screen, as `fitToday` does Today's. */
export function fitLine(width: number, room: number, top: number): LineFit {
  const wide = width / STAGE.width;
  const tall = (room - CLEAR - EMPTY - BARE - top - HEADED) / (STAGE_FOOT - HEADS);
  const k = Math.min(MOST, Math.max(LEAST * wide, Math.min(wide, tall)));
  const y = top + HEADED - HEADS * k;
  const line = y + STAGE_FOOT * k;
  return {
    fit: { k, x: (width - STAGE.width * k) / 2, y },
    names: line + NAMES,
    foot: line + LINES,
    buttons: line + BUTTONS,
    empty: line + EMPTY,
    height: line + NEXT,
  };
}

/** Profile's, from the status bar's foot: the foot of its count, the body's own stage, what's said over the muscles, and the totals. */
const COUNT = 158;
const STANDS = { left: 60, top: 81, width: 270, height: 560 };
const SAID = 173;
const TOTALS = 633;
/** How tall the totals are, and the room under them. */
const TOTAL = 48;
const AFTER = 12;

export type SelfFit = {
  k: number;
  top: number;
  /** How far what's beside the body stands in from the sides: on a wide screen it stays by it. */
  side: number;
  /** Where the count's digits stand. */
  count: number;
  stands: { left: number; top: number; width: number; height: number };
  said: number;
  totals: number;
  height: number;
};

/** Fits Profile's first screen, as `fitToday` does Today's. */
export function fitSelf(width: number, room: number, top: number): SelfFit {
  const wide = width / STAGE.width;
  const tall = (room - CLEAR - TOTAL - top) / TOTALS;
  const k = Math.min(MOST, Math.max(LEAST * wide, Math.min(wide, tall)));
  const totals = top + TOTALS * k;
  return {
    k,
    top,
    side: Math.max(0, (width - STAGE.width * MOST) / 2),
    count: top + COUNT * k,
    stands: {
      left: width / 2 + (STANDS.left - STAGE.width / 2) * k,
      top: top + STANDS.top * k,
      width: STANDS.width * k,
      height: STANDS.height * k,
    },
    said: top + SAID * k,
    totals,
    height: totals + TOTAL + AFTER,
  };
}
