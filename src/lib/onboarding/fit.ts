import { STAGE } from '../one/camera';
import type { Fit } from '../one/scenes';
import type { Step } from './steps';

/** The main button's height, its room at the sides, and the least there is under it. */
export const GO = 64;
export const SIDE = 20;
const UNDER = 20;
/** Over a keyboard the button is this far from it. */
const OVER_KEYS = 16;

/** From the status bar's foot: Back, the bars, the question, and the question's own foot. */
const BACK = 3;
const BARS = 25;
const ASK = 55;
const ASKED = 89;

export type Page = {
  width: number;
  height: number;
  back: number;
  bars: number;
  ask: number;
  /** Where the pictures may start. */
  under: number;
  /** The main button's top, and what's under it. */
  go: number;
  foot: number;
};

/** Where a question's parts are on a screen. `keyboard` is how much of it one covers. */
export function pageOf(width: number, height: number, insets: { top: number; bottom: number }, keyboard = 0): Page {
  const foot = keyboard > 0 ? keyboard + OVER_KEYS : Math.max(insets.bottom + 6, UNDER);
  return {
    width,
    height,
    back: insets.top + BACK,
    bars: insets.top + BARS,
    ask: insets.top + ASK,
    under: insets.top + ASKED,
    go: height - foot - GO,
    foot,
  };
}

/** How far over the main button each step's own controls start. */
export const OVER = {
  /** The answers to choose from end here. */
  list: 20,
  /** The colours and the chosen one's name, − and +, and the line between them. */
  colors: 162,
  named: 196,
  steps: 118,
  note: 41,
  /** What an account holds. */
  counts: 192,
};

/** The pages with a picture: the questions, and the one for someone who's back. */
export type Pictured = Exclude<Step, 'every'> | 'back';
/** Those whose picture has the page to itself. */
type Alone = Exclude<Pictured, 'days'>;

/** The part of the stage each picture is in: from its top to what it stands over, and how much lower it's put. */
const HEAD = 136;
const places: Record<Alone, { foot: number; down: number }> = {
  back: { foot: 548, down: 14 },
  name: { foot: 428, down: 34 },
  goal: { foot: 528, down: 0 },
  years: { foot: 576, down: 22 },
  gear: { foot: 576, down: 22 },
  weight: { foot: 740, down: 0 },
  height: { foot: 740, down: 0 },
  protein: { foot: 740, down: 0 },
  night: { foot: 740, down: 0 },
  // The same, so the picture stays where it is between them.
  color: { foot: 544, down: 34 },
  save: { foot: 544, down: 34 },
};
/** On a wide screen a picture grows this far: past that it would be soft. */
const MOST = 1.35;

/** Fits a step's picture between the question and what's under it, which starts at `foot`: as large as there's room for. */
export function fitStep(step: Alone, { width, under }: Page, foot: number): Fit {
  const place = places[step];
  const k = Math.max(0.3, Math.min(MOST, width / STAGE.width, (foot - under) / (place.foot - HEAD)));
  return { k, x: (width - STAGE.width * k) / 2, y: foot - (place.foot - place.down) * k };
}

/** Where what's under a step's picture starts. `rows` and `row` are how many answers there are, and one's height. */
export function footOf(step: Alone, { go }: Page, rows: number, row: number): number {
  switch (step) {
    case 'goal':
    case 'years':
    case 'gear':
      return go - OVER.list - rows * row;
    case 'back':
      return go - OVER.counts;
    case 'color':
    case 'save':
      // The colour's name, which is over two sign-in buttons too.
      return go - OVER.named;
    default:
      return go;
  }
}

/** The week: a line under the question, and then a row a day, at most and at least so high. */
const SAID = 36;
const ROW = { least: 44, most: 80 };
/** A day's name has this much of its row, and its workout is written this large: the longest, "Lower Body", is so wide a point of it. */
const DAY = 46;
const NAME = { size: 24, longest: 5.25 };
/** Whoever trains it stands beside the rows: 524 points of the stage from head to foot, a third as wide, about its middle. */
const BODY = { tall: 524, wide: 0.33, foot: 724, middle: 195 };
/** The least there is over their head, under their feet, and at either side. */
const CLEAR = { over: 42, under: 18, beside: 12 };

export type WeekFit = {
  /** The first row's top, how high each is, how large its workout is written, and how wide the day's name has it. */
  top: number;
  row: number;
  name: number;
  day: number;
  /** Where the longest workout's name ends. */
  end: number;
  body: Fit;
};

/** Fits the week under its question, with the phone's text size, `scale`. */
export function fitWeek({ width, under, go }: Page, scale: number): WeekFit {
  const room = go - 14 - (under + SAID);
  const row = Math.max(ROW.least, Math.min(ROW.most, Math.floor((room * 0.92) / 7)));
  const name = Math.min(NAME.size * scale, Math.round(row * 0.46));
  const day = DAY * scale;
  const end = SIDE + day + name * NAME.longest;
  const foot = go - CLEAR.under;
  const k = Math.min(MOST, (foot - under - CLEAR.over) / BODY.tall, (width - end - 2 * CLEAR.beside) / (BODY.tall * BODY.wide));
  return {
    top: Math.round(under + SAID + (room - 7 * row) / 2),
    row,
    name,
    day,
    end,
    body: { k, x: (end + width) / 2 - BODY.middle * k, y: foot - BODY.foot * k },
  };
}
