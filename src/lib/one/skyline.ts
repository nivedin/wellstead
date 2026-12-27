import { STAGE } from './camera';
import type { Extent } from './figures';
import { BLEED } from './scenes';

/**
 * How high a picture reaches where the number stands, in points of the stage, in columns this wide from its left. `near`
 * is the top of what's in front of the number; `black`, by day, the top of what's as black as the number where it stands.
 */
export type Skyline = { near: number[]; black: number[] };
const COLUMN = 5;
/** What's lower than this, no number reaches. */
const LOWEST = 340;

type Rows = { top: number; foot: number };

/** A print's own pixels: the rows in front of the number, and under them those behind it, `sharp` pixels to a point. */
type Printed = { pixels: Uint8Array; width: number; near: Rows; far: Rows; sharp: number };

/** Reads the skyline off a print whose number stands on `foot`; by night nothing is as white as the number. */
export function skylineOf({ pixels, width, near, far, sharp }: Printed, foot: number, dark: boolean): Skyline {
  const columns = Array.from({ length: (STAGE.width + 2 * BLEED) / COLUMN }, (_, i) => Math.floor((i + 0.5) * COLUMN * sharp));
  const nearRows = Math.round((near.foot - near.top) * sharp);
  const lowest = Math.max(0, Math.floor((LOWEST - near.top) * sharp));
  /** Where a pixel is in the print, or -1 past the edge of its part. */
  const at = (part: Rows, y: number, x: number) => {
    const row = Math.floor((y - part.top) * sharp);
    return row < 0 || y >= part.foot ? -1 : ((part === far ? nearRows + row : row) * width + x) * 4;
  };
  const isBlack = (y: number, x: number) => {
    const [front, back] = [at(near, y, x), at(far, y, x)];
    const over = front < 0 ? 0 : pixels[front + 3] / 255;
    const of = (k: number) => (front < 0 ? 0 : pixels[front + k]) + (back < 0 ? 0 : pixels[back + k] * (1 - over));
    return of(3) > 200 && Math.max(of(0), of(1), of(2)) < 60;
  };
  return {
    near: columns.map((x) => {
      for (let row = 0; row < lowest; row++) if (pixels[(row * width + x) * 4 + 3] > 127) return near.top + row / sharp;
      return LOWEST;
    }),
    black: columns.map((x) => {
      if (dark) return LOWEST;
      let y = foot;
      while (y > 0 && isBlack(y - 1, x)) y--;
      return y < foot ? y : LOWEST;
    }),
  };
}

/** The air left under a point, and between black and black. */
const AIR = 5;
const APART = 1;
/** As far as a picture is moved. */
const MOST = 70;

/**
 * How far down to move a picture for a number that stands on `foot` to be read. A digit still is with its foot covered,
 * but a point would be gone, and black on black runs together. `zoom` is how the picture is enlarged, and about where.
 */
export function clearance(
  { near, black }: Skyline,
  { left, right, point }: Extent,
  foot: number,
  zoom: { by: number; x: number; y: number },
): number {
  const under = (tops: number[], from: number, to: number, air: number) =>
    tops.reduce((most, y, i) => {
      const x = zoom.x + (-BLEED + i * COLUMN - zoom.x) * zoom.by;
      if (x + COLUMN * zoom.by < from || x > to || y >= LOWEST) return most;
      return Math.max(most, foot + air - (zoom.y + (y - zoom.y) * zoom.by));
    }, 0);
  return Math.min(MOST, Math.max(point ? under(near, point.left - AIR, point.right + AIR, AIR) : 0, under(black, left, right, APART)));
}
