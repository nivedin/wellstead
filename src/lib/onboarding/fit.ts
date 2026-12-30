import { STAGE } from '../one/camera';
import type { Fit } from '../one/scenes';

/** The main button's height, its room at the sides, and the least there is under it. */
const GO = 64;
export const SIDE = 20;
const UNDER = 20;

/** From the status bar's foot to where a picture may start: its page's top line, and its number's room. */
const HEADED = 89;

export type Page = {
  width: number;
  /** Where the picture may start. */
  under: number;
  /** The main button's top, and what's under it. */
  go: number;
  foot: number;
};

/** Where a page that counts something has its parts on a screen. */
export function pageOf(width: number, height: number, insets: { top: number; bottom: number }): Page {
  const foot = Math.max(insets.bottom + 6, UNDER);
  return { width, under: insets.top + HEADED, go: height - foot - GO, foot };
}

/** How far over the main button − and + start. */
export const OVER = { steps: 118 };

/** The part of the stage the plinth and what's on it are in: from its top to what it stands over. */
const HEAD = 136;
const FOOT = 740;
/** On a wide screen a picture grows this far: past that it would be soft. */
const MOST = 1.35;

/** Fits the plinth over the main button: as large as there's room for. */
export function fitPlinth({ width, under, go }: Page): Fit {
  const k = Math.max(0.3, Math.min(MOST, width / STAGE.width, (go - under) / (FOOT - HEAD)));
  return { k, x: (width - STAGE.width * k) / 2, y: go - FOOT * k };
}
