import { Skia, TileMode, type SkCanvas, type SkPaint, type SkParagraph } from '@shopify/react-native-skia';
import { Platform } from 'react-native';

import { type } from '@/components/one/pictures';
import { CLOSER } from '@/lib/tabs/letters';
import { TRACK, written } from '@/lib/tabs/name';

const IOS = process.env.EXPO_OS === 'ios';
/**
 * How much of what's between two letters a line of text has before its first one, and at both its ends: iOS has all of it
 * after each letter, Android half on either side, and from 15 on none at the ends.
 */
const ENDS = IOS ? { before: 0, both: 1 } : Number(Platform.Version) < 35 ? { before: 0.5, both: 1 } : { before: 0, both: 0 };
/** The system's bold, by a name of its own, for a paragraph to ask for: on neither platform does it know the system's. */
const FAMILY = 'Bar';
const fonts = Skia.TypefaceFontProvider.Make();
const bold = type.figures.getTypeface();
if (bold) fonts.registerFont(bold, FAMILY);

/** A line of text, `size` high. Letters the system's bold doesn't have, or an emoji, come from whichever font does. */
function set(text: string, size: number, track: number, paint?: SkPaint): SkParagraph {
  const line = Skia.ParagraphBuilder.Make({ maxLines: 1 }, fonts)
    .pushStyle({ fontFamilies: [FAMILY], fontSize: size, letterSpacing: track * size, fontStyle: { weight: 700 } }, paint)
    .addText(text)
    .pop()
    .build();
  line.layout(100_000);
  return line;
}

const MEASURED = 100;
/** How wide a text is at size 1, set so close. */
function measure(track: number): (text: string) => number {
  const known = new Map<string, number>();
  return (text) => {
    let width = known.get(text);
    if (width === undefined) {
      width = set(text, MEASURED, track).getLongestLine() / MEASURED;
      if (known.size > 500) known.clear();
      known.set(text, width);
    }
    return width;
  };
}
const wide = measure(TRACK);

const edges = new Map<string, number>();
/** How far a letter's own edge is from where its room starts, at size 1. */
export function bearing(letter: string): number {
  let edge = edges.get(letter);
  if (edge === undefined) {
    const font = type.figures;
    const shape = font.getGlyphIDs(letter)[0] ? Skia.Path.MakeFromText(letter, 0, 0, font) : null;
    edge = shape ? shape.computeTightBounds().x / font.getSize() : 0;
    edges.set(letter, edge);
  }
  return edge;
}

const first = (text: string) => [...text][0] ?? '';

/** Letters set so close, at size 1. */
export type Written = {
  /** How wide a line is from its first letter's own edge, without the room after its last. */
  wide: (text: string) => number;
  /** All the room it takes, as text on a page; and how far into that the own edge of its letter `i` is. */
  room: (text: string) => number;
  edge: (text: string, i: number) => number;
  /** Writes it, its first letter's own edge at `x`, and its foot at `y`. */
  draw: (canvas: SkCanvas, text: string, size: number, x: number, y: number, paint: SkPaint) => void;
};
/** A letter's room, and how far into it its own edge is. */
type Cut = Record<string, readonly [room: number, edge: number]>;

function writes(track: number, cut?: Cut): Written {
  const measured = measure(track);
  /** The room of its letters, each with all that's between it and the next. */
  const all = (text: string) =>
    cut ? [...text].reduce((sum, letter) => sum + (cut[letter] ? cut[letter][0] + track : measured(letter)), 0) : measured(text);
  const own = (letter: string) => cut?.[letter]?.[1] ?? bearing(letter);
  return {
    room: (text) => all(text) - track * (1 - ENDS.both),
    edge: (text, i) => {
      const letter = first(text.slice(i));
      // With the letter itself: a space at the end isn't measured.
      return all(text.slice(0, i) + letter) - all(letter) + own(letter) + track * ENDS.before;
    },
    wide: (text) => all(text) - track - own(first(text)),
    draw: (canvas, text, size, x, y, paint) => {
      const line = set(text, size, track, paint);
      const { baseline } = line.getLineMetrics()[0] ?? { baseline: size };
      // Here half of it is before the first letter.
      line.paint(canvas, x - (bearing(first(text)) + track / 2) * size, y - baseline);
    },
  };
}

/** iOS has other figures for large text than the ones Skia finds, from 0 to 9 all as wide as each other, each with its own edge. */
const EDGES = [0.039, 0.119, 0.063, 0.046, 0.035, 0.067, 0.039, 0.055, 0.04, 0.046];
const large: Cut = {
  ...Object.fromEntries(EDGES.map((edge, figure) => [figure, [0.647, edge]])),
  ',': [0.241, 0.019],
  '.': [0.241, 0.041],
};

const giant = writes(CLOSER);
/**
 * The same letters as text: as far apart as a page's name has them, and as its one number has its figures. On iOS a
 * name's are closer here than there, as its letters for large text are narrower too.
 */
export const asName = writes(IOS ? -0.055 : -0.022);
export const asNumber = writes(-0.05, IOS ? large : undefined);

/** How wide a line of giant letters is at size 1, from its first one's own edge, without the room after its last. */
export const wideCloser = giant.wide;
/** Writes a line of giant letters, the first one's own edge at `x`, and their foot at `y`. */
export const drawCloser = giant.draw;

/** Where a name's letters are on the sheet: their size, where the last line starts and ends, and its foot. */
export type Lettered = { size: number; from: number; to: number; foot: number; lines: number };

/** Writes a name on the sheet that stands on the bar, lit from one end to the other. The matrix that stands it there is the caller's. */
export function drawName(canvas: SkCanvas, name: string, tint: { from: string; to: string }): Lettered | null {
  const { size, middle, lines } = written(name, wide);
  if (!(size > 0)) return null;
  const widths = lines.map(({ text }) => wide(text) * size);
  const half = Math.max(...widths) / 2;
  const foot = lines[lines.length - 1].foot;
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setShader(
    Skia.Shader.MakeLinearGradient(
      { x: middle - half * 0.4, y: 0 },
      { x: middle + half, y: 0 },
      [Skia.Color(tint.from), Skia.Color(tint.to)],
      null,
      TileMode.Clamp,
    ),
  );
  lines.forEach(({ text, foot: at }, i) => {
    const line = set(text, size, TRACK, paint);
    const { baseline } = line.getLineMetrics()[0] ?? { baseline: size };
    // Set a little closer than it's wide, it ends that much before its last letter's room does.
    line.paint(canvas, middle - (widths[i] - TRACK * size) / 2, at - baseline);
  });
  const last = widths[widths.length - 1] - TRACK * size;
  return { size, from: middle - last / 2, to: middle + last / 2 + TRACK * size, foot, lines: lines.length };
}
