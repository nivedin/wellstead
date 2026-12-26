import { Skia, type SkCanvas, type SkFont, type SkPaint } from '@shopify/react-native-skia';
import { useEffect, useRef } from 'react';
import {
  Easing,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { CAP, place, SMALL, spread, type Place } from '@/lib/one/figures';

import { type, type Type } from './pictures';

const ease = Easing.bezier(0.23, 1, 0.32, 1);

/** What the number was and is, which way its digits roll, and while it counts, what their places are for. */
export type Said = { was: string; is: string; by: number; seats?: string };

/** The big number in motion: what it says and said, how far one has rolled into the other, and where it is. */
export type Moving = {
  said: SharedValue<Said>;
  roll: SharedValue<number>;
  size: SharedValue<number>;
  x: SharedValue<number>;
  col: SharedValue<number>;
  /** 1 once it's been said, less while it's only a zero to fill in. */
  sure: SharedValue<number>;
  /** 1 while the mark where the next figure goes is lit; it blinks. */
  caret: SharedValue<number>;
  /** 1 while it's typed: the unit makes room for the mark. */
  open: SharedValue<number>;
};

type Shown = {
  figures: string;
  /** Up or down, for which way its digits roll; 0 changes them where they are. */
  by?: number;
  /** Keeps room for a half, so it stays put while it changes. */
  roomy?: boolean;
  /** The largest it's drawn. */
  most: number;
  known?: boolean;
  /** Being typed: the mark blinks after its last figure. */
  typing?: boolean;
};

export function useMoving({ figures, by = 0, roomy = false, most, known = true, typing = false }: Shown): Moving {
  const still = useReducedMotion();
  const first = place(figures, roomy, most, type.widths);
  const said = useSharedValue<Said>({ was: figures, is: figures, by: 0 });
  const roll = useSharedValue(1);
  const size = useSharedValue(first.size);
  const x = useSharedValue(first.x);
  const col = useSharedValue(first.col);
  const sure = useSharedValue(known ? 1 : 0.4);
  const caret = useSharedValue(0);
  const open = useSharedValue(typing ? 1 : 0);
  const begun = useRef(false);

  useEffect(() => {
    if (said.get().is !== figures) {
      said.set({ was: said.get().is, is: figures, by: still ? 0 : by });
      roll.set(0);
      roll.set(withTiming(1, { duration: 200, easing: Easing.linear }));
    }
    const to = place(figures, roomy, most, type.widths);
    // Where it is when it's first shown; it moves there from then on, or with Reduce Motion is there at once.
    const duration = still || !begun.current ? 0 : by !== 0 ? 240 : 340;
    size.set(withTiming(to.size, { duration, easing: ease }));
    x.set(withTiming(to.x, { duration, easing: ease }));
    col.set(withTiming(to.col, { duration, easing: ease }));
    begun.current = true;
  }, [figures, by, roomy, most, still, said, roll, size, x, col]);

  useEffect(() => {
    sure.set(withTiming(known ? 1 : 0.4, { duration: 120 }));
  }, [known, sure]);

  useEffect(() => {
    open.set(withTiming(typing ? 1 : 0, { duration: still ? 0 : 160, easing: ease }));
  }, [typing, still, open]);

  // Lit again with every figure typed.
  useEffect(() => {
    if (!typing || still) {
      caret.set(typing ? 1 : 0);
      return;
    }
    const at = (value: number, after: number) => withDelay(after, withTiming(value, { duration: 0 }));
    caret.set(withRepeat(withSequence(at(1, 0), at(0, 583), at(0, 477)), -1));
  }, [typing, figures, still, caret]);

  return { said, roll, size, x, col, sure, caret, open };
}

const cubic = (t: number) => {
  'worklet';
  return 1 - (1 - t) ** 3;
};
const clamp = (t: number) => {
  'worklet';
  return Math.min(1, Math.max(0, t));
};

/** One character of the big type, its foot at `y`. */
export function drawFigure(
  canvas: SkCanvas,
  char: string,
  x: number,
  y: number,
  size: number,
  paint: SkPaint,
  font: SkFont,
) {
  'worklet';
  canvas.save();
  canvas.translate(x, y);
  canvas.scale(size / 100, size / 100);
  canvas.drawText(char, 0, 0, paint, font);
  canvas.restore();
}

/** How far a digit rolls. */
const ROLL = 22;

/** What the numbers are written with: the figures' paint, the fainter words', and the type. */
type Ink = Type & { paint: SkPaint; quiet: SkPaint };

const inks = [false, true].map((dark): Ink => {
  const paints = [1, 2].map(() => {
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(Skia.Color(dark ? '#FFFFFF' : '#131316'));
    return paint;
  });
  return { ...type, paint: paints[0], quiet: paints[1] };
});

export const inkOf = (dark: boolean): Ink => inks[dark ? 1 : 0];

const mark = Skia.Paint();
mark.setAntiAlias(true);

/** Draws the number with its foot at `foot`, `word` at its shoulder, and in `accent` the mark that blinks after it. */
export function drawMoving(
  canvas: SkCanvas,
  moving: Moving,
  foot: number,
  word: string,
  light: number,
  ink: Ink,
  accent: string,
) {
  'worklet';
  const { was, is, by, seats } = moving.said.get();
  const at: Place = { size: moving.size.get(), x: moving.x.get(), col: moving.col.get() };
  const alpha = light * moving.sure.get();
  const t = moving.roll.get();
  // A colon stands between the figures, not on their foot.
  const footOf = (f: { char: string; size: number }) => foot - 0.5 - (f.char === ':' ? 0.062 * f.size : 0);
  const next = spread(is, at, ink.widths, seats);
  if (t < 1 && was !== is) {
    const before = spread(was, at, ink.widths);
    // A number of the same shape keeps the digits that haven't changed.
    const kept = (i: number) => was.length === is.length && was[i] === is[i];
    const [into, out] = [cubic(t), clamp(t / 0.6)];
    for (let i = 0; i < before.length; i++) {
      if (kept(i)) continue;
      ink.paint.setAlphaf(alpha * (1 - out));
      drawFigure(canvas, before[i].char, before[i].x, footOf(before[i]) - by * ROLL * out, before[i].size, ink.paint, ink.figures);
    }
    for (let i = 0; i < next.length; i++) {
      ink.paint.setAlphaf(kept(i) ? alpha : alpha * into);
      drawFigure(canvas, next[i].char, next[i].x, footOf(next[i]) + (kept(i) ? 0 : by * ROLL * (1 - into)), next[i].size, ink.paint, ink.figures);
    }
  } else {
    ink.paint.setAlphaf(alpha);
    for (const f of next) drawFigure(canvas, f.char, f.x, footOf(f), f.size, ink.paint, ink.figures);
  }
  const last = next[next.length - 1];
  const half = is.indexOf('.') >= 0;
  const end = last ? last.x + (ink.widths[last.char] ?? 0.6) * last.size : at.x;
  const typing = moving.caret.get();
  const sure = moving.sure.get();
  if (word) {
    ink.quiet.setAlphaf(0.62 * light);
    // Clear of the mark, once that's after a figure.
    const room = half ? 9 : Math.max(0, end + 17 - at.col) * moving.open.get() * clamp((sure - 0.4) / 0.6);
    canvas.drawText(word, at.col + room, foot - CAP * at.size + 16, ink.quiet, ink.words);
  }
  if (typing > 0) {
    // Before the faint number while nothing's typed, and as tall as what it stands beside.
    const fresh = sure < 0.7;
    const tall = CAP * at.size * (half && !fresh ? SMALL : 1);
    const x = fresh ? at.x - 6 : end + 5;
    mark.setColor(Skia.Color(accent));
    mark.setAlphaf(typing * light);
    canvas.drawRRect({ rect: { x, y: foot - tall - 2, width: 4, height: tall + 4 }, rx: 2, ry: 2 }, mark);
  }
}
