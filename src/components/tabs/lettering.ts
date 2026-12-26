import { Skia, TileMode, type SkCanvas, type SkPaint, type SkParagraph } from '@shopify/react-native-skia';

import { type } from '@/components/one/pictures';
import { TRACK, written, type Load } from '@/lib/tabs/name';

/** The system's bold, by a name of its own, for a paragraph to ask for: on neither platform does it know the system's. */
const FAMILY = 'Bar';
const fonts = Skia.TypefaceFontProvider.Make();
const bold = type.figures.getTypeface();
if (bold) fonts.registerFont(bold, FAMILY);

/** A line of text, `size` high. Letters the system's bold doesn't have, or an emoji, come from whichever font does. */
function set(text: string, size: number, paint?: SkPaint): SkParagraph {
  const line = Skia.ParagraphBuilder.Make({ maxLines: 1 }, fonts)
    .pushStyle({ fontFamilies: [FAMILY], fontSize: size, letterSpacing: TRACK * size, fontStyle: { weight: 700 } }, paint)
    .addText(text)
    .pop()
    .build();
  line.layout(100_000);
  return line;
}

const MEASURED = 100;
const known = new Map<string, number>();
/** How wide a text is at size 1. */
function wide(text: string): number {
  let width = known.get(text);
  if (width === undefined) {
    width = set(text, MEASURED).getLongestLine() / MEASURED;
    if (known.size > 500) known.clear();
    known.set(text, width);
  }
  return width;
}

/** From one end of a name to the other, or from its top to its foot. */
export type Tint = { from: string; to: string; down: boolean };

/** Where a name's letters are on the sheet: their size, where the last line starts and ends, and its foot. */
export type Lettered = { size: number; from: number; to: number; foot: number; lines: number };

/** Writes a name on the sheet that stands on the bar. The matrix that stands it there is the caller's. */
export function drawName(canvas: SkCanvas, name: string, load: Load, tint: Tint): Lettered | null {
  const { size, middle, lines } = written(name, load, wide);
  if (!(size > 0)) return null;
  const widths = lines.map(({ text }) => wide(text) * size);
  const half = Math.max(...widths) / 2;
  const top = lines[0].foot - 0.72 * size;
  const foot = lines[lines.length - 1].foot;
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setShader(
    Skia.Shader.MakeLinearGradient(
      tint.down ? { x: 0, y: top } : { x: middle - half * 0.4, y: 0 },
      tint.down ? { x: 0, y: foot } : { x: middle + half, y: 0 },
      [Skia.Color(tint.from), Skia.Color(tint.to)],
      null,
      TileMode.Clamp,
    ),
  );
  lines.forEach(({ text, foot: at }, i) => {
    const line = set(text, size, paint);
    const { baseline } = line.getLineMetrics()[0] ?? { baseline: size };
    // Set a little closer than it's wide, it ends that much before its last letter's room does.
    line.paint(canvas, middle - (widths[i] - TRACK * size) / 2, at - baseline);
  });
  const last = widths[widths.length - 1] - TRACK * size;
  return { size, from: middle - last / 2, to: middle + last / 2 + TRACK * size, foot, lines: lines.length };
}
