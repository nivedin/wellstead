import { plusFeatures } from '../plus-words';
import { fitToday, type TodayFit } from '../tabs/fit';
import { DRAWN, type Place, type Spot } from './pieces';

/**
 * Where everything on the pages stands, on any screen. They were drawn for one 402 by 874: on a shorter one the pictures
 * give way first, and on a narrower one all of it.
 */

/** The main button's height, and the least there is under it and between it and a keyboard. */
export const GO = 64;
const UNDER = 20;
export const OVER_KEYS = 16;

/** The words' room at the sides, the buttons', and how wide a page gets: on a tablet it's a column in the middle. */
export const SIDE = 24;
export const EDGE = 20;
const WIDEST = 520;

/** From the status bar's foot: Back, the bars, the question and its foot; and from there the number, on a screen as tall as drawn. */
const BACK = 3;
const BARS = 26;
const ASK = 50;
const ASKED = 34;
const FIGURE = { over: 1, size: 124, least: 76 };
/** How much of a page there is between the question and the button, as drawn. */
const TALL = 628;

export type Page = {
  width: number;
  height: number;
  /** How far the words are from either side, and the buttons; and how wide what's between the first is. */
  side: number;
  edge: number;
  wide: number;
  /** How far words follow the phone's text size. */
  text: number;
  back: number;
  bars: number;
  ask: number;
  /** The question's foot. */
  under: number;
  /** The number: its top, how large it is, and where the next thing may start. */
  figure: { top: number; size: number; foot: number };
  /** The main button's top, and how far its foot is from the screen's. */
  go: number;
  foot: number;
};

type Insets = { top: number; bottom: number };

/** Where a page's own parts are on a screen. `keyboard` is how much of it one covers. */
export function pageOf(width: number, height: number, insets: Insets, text = 1, keyboard = 0): Page {
  const foot = keyboard > 0 ? keyboard + OVER_KEYS : Math.max(insets.bottom + 6, UNDER);
  const beside = Math.max(0, (width - WIDEST) / 2);
  const under = insets.top + ASK + ASKED;
  const go = height - foot - GO;
  // As if there were no keyboard: a page doesn't change as one comes.
  const room = (height - Math.max(insets.bottom + 6, UNDER) - GO - under) / TALL;
  const size = Math.round(Math.max(FIGURE.least, FIGURE.size * Math.min(1, width / DRAWN, 0.29 + 0.73 * room)));
  const top = under + FIGURE.over;
  return {
    width,
    height,
    side: beside + SIDE,
    edge: beside + EDGE,
    wide: width - 2 * (beside + SIDE),
    text,
    back: insets.top + BACK,
    bars: insets.top + BARS,
    ask: insets.top + ASK,
    under,
    figure: { top, size, foot: top + size },
    go,
    foot,
  };
}

/** An answer's height; how far over the button the last one ends; and Import's height, with what's over and under it. */
const ROW = { tall: 48, least: 44 };
const ENDS = 12;
const IMPORT = { tall: 44, over: 6, under: 8 };

/** The answers, and Import under them where it is. */
export function answersOf({ go, figure, text }: Page, count: number, imports = false) {
  const end = go - (imports ? IMPORT.under + IMPORT.tall + IMPORT.over : ENDS);
  // On a short screen they stand closer, for the picture.
  const row = Math.round(Math.max(ROW.least, Math.min(ROW.tall * text, ((end - figure.foot) * 0.64) / count)));
  return { top: end - count * row, row, imports: go - IMPORT.under - IMPORT.tall };
}

/** What the touched day says under the week: its name, the workout and what that's for. */
const TOLD = { name: 22, workout: 46, trains: 22, over: 108, least: 14 };
export const dayOf = ({ go, figure, text }: Page) => {
  const tall = (TOLD.name + TOLD.workout + TOLD.trains) * text;
  const room = go - figure.foot;
  const top = go - tall - Math.max(TOLD.least, Math.min(TOLD.over, room * 0.215));
  return { top, tall, workout: top + TOLD.name * text, trains: top + (TOLD.name + TOLD.workout) * text };
};

/** What Health would give and be given. */
const LIST = { tall: 110, over: 100, least: 18 };
export const listOf = ({ go, under, text }: Page) => {
  const tall = LIST.tall * text;
  return { top: go - tall - Math.max(LIST.least, Math.min(LIST.over, (go - under) * 0.16)), tall };
};

/** The daily goals: three rows, each a name, a number and its strokes, with a pair of buttons on the right. */
const DAILY = { over: 16, step: 188, least: 104, strokes: 112, under: 24, figure: 54, small: 0.74, name: 22 };
export const STEPS = { size: 52, apart: 10 };
/** How tall the line a row's number stands on is, for its size. */
export const FIGURE_LINE = 1.08;
export function dailyOf({ under, go }: Page, rows: number) {
  const room = go - DAILY.under - under;
  const step = Math.min(DAILY.step, Math.max(DAILY.least, room / rows));
  const k = Math.min(1, step / 164);
  const top = under + Math.min(DAILY.over, Math.max(0, (room - rows * step) / 2));
  return { k, figure: DAILY.figure * Math.max(DAILY.small, k), tops: Array.from({ length: rows }, (_, i) => top + i * step), strokes: DAILY.strokes * k };
}

/**
 * The messages: how tall one is, and from one to the next. Its words have what the mark and the switch leave of its width,
 * and on a narrow screen they're smaller, for the longest line there is.
 */
const TELL = { tall: 100, step: 118, over: 90, share: 0.31, words: 16, least: 12.5, beside: 141, longest: 200 };
export function tellsOf({ under, go, text, wide }: Page, count: number) {
  const room = go - 12 - under;
  const tall = Math.min(TELL.tall * text, (room - 24) / 3);
  const step = Math.min(TELL.step * text, tall + (room - 3 * tall) / 3);
  const top = under + Math.max(0, Math.min(TELL.over, (room - 2 * step - tall) * TELL.share));
  const words = Math.max(TELL.least, TELL.words * Math.min(1, (wide - TELL.beside) / (TELL.longest * text)));
  return { tall, tops: Array.from({ length: count }, (_, i) => top + i * step), words };
}

/** The colour's name, and the colours: six to a row, each so wide, with this between two rows. */
const HUE = { over: 6, size: 62, line: 70 };
const SWATCH = { most: 54, least: 44, gap: 8, rows: 3, over: 36, close: 16 };
export function colorsOf({ under, go, wide }: Page) {
  const k = Math.min(1, wide / (DRAWN - 2 * SIDE));
  const room = go - under;
  const cell = Math.max(SWATCH.least, Math.min(SWATCH.most, wide / 6.4, room * 0.086));
  const tall = SWATCH.rows * cell + (SWATCH.rows - 1) * SWATCH.gap;
  const over = Math.max(SWATCH.close, Math.min(SWATCH.over, room * 0.057));
  return { hue: { top: under + HUE.over, size: HUE.size * k, line: HUE.line * k }, cell, gap: SWATCH.gap, top: go - over - tall };
}

/** The first page's name, and the line under it. */
export function welcomeOf({ go, height }: Page) {
  const line = go - Math.max(76, Math.min(129, height * 0.1476));
  return { title: line - 93, line: line - 27 };
}

const between = (a: number, b: number, t: number) => a + (b - a) * t;
const within = (v: number, least: number, most: number) => Math.min(most, Math.max(least, v));

/**
 * Plus: its picture, the names of what it adds, a row of prices, and the links over the button. What the names, the prices
 * and the links leave is the picture's and what's between them. On a short screen they stand close, and then the names give
 * way too. `prices`, there's more than one to pick from.
 */
const OFFER = {
  name: { tall: 44, least: 34, size: 23 },
  price: 74,
  link: 44,
  /** Over the prices, over the links and under them: close, where that's all that's left, and as drawn. The links have room of their own. */
  over: { prices: [8, 32], links: [-4, 28], go: [-4, 30], left: [120, 286], most: 1.35 },
  /** The picture's height, with what its words need, and the least there is for it. */
  picture: { tall: 136, least: 110, beside: 20 },
} as const;
const FEATURES = plusFeatures.length;
export function plusOf({ under, go, text, width }: Page, prices = true) {
  const { name, link, over, picture } = OFFER;
  const price = prices ? OFFER.price * (1 + (text - 1) * 0.6) : 0;
  const room = go - under - price - link;
  const row = within((room - picture.least) / FEATURES, name.least, name.tall * text);
  const t = within((room - FEATURES * row - over.left[0]) / (over.left[1] - over.left[0]), 0, over.most);
  const links = go - between(...over.go, t) - link;
  const priced = links - between(...over.links, t) - price;
  const names = priced - (prices ? between(...over.prices, t) : 0) - FEATURES * row;
  const free = names - under;
  return {
    picture: { y: under + free / 2 - 4 * Math.min(1, t), k: Math.min(MOST, width / DRAWN, (free - picture.beside) / picture.tall) },
    names: { top: names, row, size: Math.min(name.size * text, row * 0.62) },
    prices: { top: priced, tall: price },
    links: { top: links, tall: link },
  };
}

/** Once Plus is theirs: the logo, two large lines, one for when it's paid again, and a row for each of what it adds. */
const YOURS = {
  tall: [480, 708],
  row: { tall: 50, least: 44 },
  /** Under the rows, over them, and over the line for what's paid: on the shortest screen, and as drawn. */
  under: [16, 48],
  over: [16, 38],
  title: { size: 42, line: 45, over: 10 },
  line: 22,
  /** The plus beside the logo is so high over its middle, and that far at least under the line for how far they are. */
  logo: { room: 250, middle: 0.44, high: 62, clear: 14 },
} as const;
export function yoursOf({ back, go, text, wide, width }: Page) {
  const { tall, row, under, over, title, line, logo } = YOURS;
  const top = back - BACK;
  const t = within((go - top - tall[0]) / (tall[1] - tall[0]), 0, 1.2);
  const each = within(((go - top) / tall[1]) * row.tall, row.least, row.tall * text);
  const rows = go - between(...under, t) - FEATURES * each;
  const said = rows - between(...over, t) - line * text;
  const large = Math.min(1, wide / (DRAWN - 2 * SIDE));
  const head = said - title.over - 2 * title.line * large;
  const room = head - top;
  const k = Math.min(MOST, width / DRAWN, room / logo.room);
  return {
    logo: { y: Math.max(top + room * logo.middle, back + 22 + logo.clear + logo.high * k), k },
    title: { top: head, size: title.size * large, line: title.line * large },
    said,
    rows: { top: rows, each },
  };
}

/** The dials, and what's under them: − and +, and the keys where one's typed. */
export const PAIR = 56;
const PAIRED = 20;
export const KEYS = { row: 56, over: 12 };
export const pairTop = ({ go }: Page) => go - PAIRED - PAIR;

export type Area = { left: number; right: number; top: number; foot: number };
/** Beside a button a finger still means it. */
export const NEAR = 6;
/** Where a finger takes the touched day's workout to another: its line, from one side of the page to the other. */
export const turnsOf = (page: Page): Area => {
  const { workout, trains } = dayOf(page);
  const { side, wide } = page;
  return { left: side - SIDE, right: side + wide + SIDE, top: workout - NEAR, foot: trains + NEAR };
};
/** The buttons a page has to hold down, and what's turned on it: a finger that starts there isn't on its way to another page. */
export function heldOf(place: Place, page: Page, rows: number): Area[] {
  const { width, side } = page;
  const area = (left: number, top: number, wide: number, tall: number): Area => ({
    left: left - NEAR,
    right: left + wide + NEAR,
    top: top - NEAR,
    foot: top + tall + NEAR,
  });
  if (place === 'days') return [turnsOf(page)];
  if (place === 'protein') return [side, width - side - PAIR].map((left) => area(left, pairTop(page), PAIR, PAIR));
  if (place !== 'daily') return [];
  const { tops, figure } = dailyOf(page, rows);
  const pair = 2 * STEPS.size + STEPS.apart;
  const middle = (DAILY.name * page.text + figure * FIGURE_LINE) / 2;
  return tops.map((top) => area(width - side - pair, top + middle - STEPS.size / 2, pair, STEPS.size));
}
export const keysTop = ({ go }: Page) => go - KEYS.over - 4 * KEYS.row;

/** What was typed stands so far over the line, and the line so far down what's left over the keyboard. */
const NAME = { size: 68, line: 80, over: 2 };
export function nameOf({ under, go }: Page) {
  const line = Math.round(Math.max(under + NAME.line + NAME.over, under + (go - under) * 0.49));
  return { line, top: line - NAME.line - NAME.over, size: NAME.size, tall: NAME.line };
}

/**
 * Each page's picture as it was drawn, on a screen 402 wide: what's over it ends at `from`, what's under it starts at `to`,
 * and its middle's at `y`. On another screen it keeps its share of what's between them.
 */
const drawn = {
  welcome: { from: 62, to: 548, y: 296 },
  goal: { from: 267, to: 566, y: 512 },
  years: { from: 267, to: 568, y: 402 },
  gear: { from: 267, to: 614, y: 408 },
  days: { from: 267, to: 572, y: 368 },
  health: { from: 142, to: 560, y: 262 },
  weight: { from: 267, to: 770, y: 496 },
  height: { from: 267, to: 770, y: 512 },
  protein: { from: 267, to: 694, y: 466 },
  color: { from: 218, to: 556, y: 344 },
  save: { from: 142, to: 652, y: 356 },
};
const MOST = 1.35;

/** How many answers each question has. */
const ANSWERS = { goal: 4, years: 3, gear: 3 };
/** What's said over the sign-in buttons, and what an account holds over its two. */
export const LEGAL = 118;
export const HOLDS = 118;

type Around = {
  insets: Insets;
  /** They've said what they weigh, so there's a day's protein: a goal of its own, and a message. */
  weighed: boolean;
  /** How much of the screen Today's tab bar takes. */
  bar: number;
  /** The keys are up, over the button. */
  typing?: boolean;
  /** A keyboard is, and this is the page with it. */
  typed?: Page;
  /** There's only one plan of Plus to buy, as for someone who has another: so no row of prices. */
  single?: boolean;
};

/** Today's first screen, as its own page has it. */
export const todayOf = ({ width, height }: Page, { insets, bar }: Pick<Around, 'insets' | 'bar'>): TodayFit => fitToday(width, height - bar, insets.top);
/** The week's plates under it: how far under, how far from the sides, and how large one is. */
const WEEK = { under: 14, side: 17, most: 44, beside: 72 };

/** Where a page's picture is on this screen. */
export function spotOf(place: Place, page: Page, around: Around): Spot {
  const { insets, weighed, typing = false, typed = page, single = false } = around;
  const { width, height, wide, under, figure, go } = page;
  const x = width / 2;
  const across = width / DRAWN;
  const inside = (of: keyof typeof drawn, from: number, to: number): Spot => {
    const was = drawn[of];
    const share = Math.max(0.3, (to - from) / (was.to - was.from));
    return { x, y: from + (was.y - was.from) * share, k: Math.min(MOST, across, share), wide, rows: [] };
  };
  switch (place) {
    case 'splash':
      return { x, y: height / 2, k: 1, wide: 128, rows: [] };
    case 'welcome':
      return inside('welcome', insets.top, welcomeOf(page).title);
    case 'goal':
      return inside('goal', figure.foot, answersOf(page, ANSWERS.goal).top);
    case 'years':
      return inside('years', figure.foot, answersOf(page, ANSWERS.years, true).top);
    case 'gear':
      return inside('gear', figure.foot, answersOf(page, ANSWERS.gear).top);
    case 'days':
      return inside('days', figure.foot, dayOf(page).top);
    case 'health':
      return inside('health', under, listOf(page).top);
    case 'weight':
    case 'height':
      return inside(place, figure.foot, typing ? keysTop(page) + 40 : go);
    case 'protein':
      return inside('protein', figure.foot, typing ? keysTop(page) : pairTop(page));
    case 'daily': {
      const { k, tops, strokes } = dailyOf(page, weighed ? 3 : 2);
      return { x, y: tops[1] + strokes, k, wide, rows: tops.map((top) => top + strokes) };
    }
    case 'tells': {
      const { tall, tops } = tellsOf(page, weighed ? 3 : 2);
      // As wide as the buttons are, and as tall as what's written on them needs.
      return { x, y: tops[1] + tall / 2, k: tall / 100, wide: wide + 8, rows: tops.map((top) => top + tall / 2) };
    }
    case 'color': {
      const { hue, top } = colorsOf(page);
      return inside('color', hue.top + hue.line, top);
    }
    case 'signin':
    case 'save':
      return inside('save', under, go - LEGAL);
    case 'back':
      return inside('save', under, go - HOLDS);
    case 'plus':
      return { x, wide, rows: [], ...plusOf(page, !single).picture };
    case 'yours':
      return { x, wide, rows: [], ...yoursOf(page).logo };
    case 'name':
      return { x, y: nameOf(typed).line, k: 1, wide, rows: [] };
    case 'today': {
      const size = Math.min(WEEK.most, Math.floor((width - WEEK.beside) / 7));
      const { height: first } = todayOf(page, around);
      return { x, y: first + WEEK.under + size / 2, k: size / WEEK.most, wide: width - 2 * WEEK.side - size, rows: [] };
    }
  }
}
