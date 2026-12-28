import {
  BlendMode,
  FilterMode,
  MipmapMode,
  Skia,
  TileMode,
  type SkCanvas,
  type SkImage,
  type SkParagraph,
  type SkPoint,
} from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';

import type { AccentId } from '@/constants/accents';
import { startOf, type Note, type Shown } from '@/lib/shown';
import { systemFont } from '@/lib/system-font';
import { widgetLooks } from '@/lib/widget-data';

const ios = process.env.EXPO_OS === 'ios';
/** It's drawn so many times its points. */
const FINE = 3;

type Weight = '500' | '600' | '700';
type Rect = { x: number; y: number; width: number; height: number };

const WHITE = '#FFFFFF';
const SECOND = 'rgba(255, 255, 255, 0.64)';

/** The lifts to come: each phone gives a picture a room of its own shape. No words reach the part that's `small`. */
const LIFTS = ios
  ? { width: 358, height: 239, body: { x: 190, y: -16, width: 234 }, small: { x: 252, y: 78, side: 106 }, row: 30, size: 15 }
  : { width: 348, height: 196, body: { x: 202, y: -12, width: 196 }, small: { x: 246, y: 56, side: 102 }, row: 27, size: 14 };
/** Left of every line, and above and below them all. */
const [LEFT, EDGE] = [16, 12];
/** The least a row can have, before some lifts are only counted. */
const LEAST = 22;
/** Between a lift and its load. */
const GAP = 14;

/** A number, and what it's of. */
const NUMBER = { width: 358, height: 179, small: { x: 173, y: 0, side: 179 } };

/** What's small beside the words of a notification that isn't opened: this part of its picture, a square of it. */
export function smallOf({ of }: Note): Rect {
  const { width, height, small } = of === 'number' ? NUMBER : LIFTS;
  return { x: small.x / width, y: small.y / height, width: small.side / width, height: small.side / height };
}

/** The system's font by names of its own, for a paragraph to ask for: it doesn't know the system's. */
const fonts = Skia.TypefaceFontProvider.Make();
for (const weight of ['500', '600', '700'] as const) {
  const face = systemFont(16, weight).getTypeface();
  if (face) fonts.registerFont(face, weight);
}

/** A line of text. Letters the system's font doesn't have come from whichever font does. */
function line(text: string, size: number, weight: Weight, colour = WHITE, spacing = -0.01, room = 1000): SkParagraph {
  const made = Skia.ParagraphBuilder.Make({ maxLines: 1, ellipsis: '…' }, fonts)
    .pushStyle({
      fontFamilies: [weight],
      fontSize: size,
      fontStyle: { weight: Number(weight) },
      fontFeatures: [{ name: 'tnum', value: 1 }],
      letterSpacing: spacing * size,
      color: Skia.Color(colour),
    })
    .addText(text)
    .pop()
    .build();
  made.layout(room);
  return made;
}

/** Writes it with its letters standing on `foot`. */
const write = (canvas: SkCanvas, text: SkParagraph, x: number, foot: number) =>
  text.paint(canvas, x, foot - (text.getLineMetrics()[0]?.baseline ?? 0));

/** How far below the middle of a row its letters stand. */
const HALF = 0.35;

const place = (canvas: SkCanvas, image: SkImage, { x, y, width, height }: Rect) =>
  canvas.drawImageRectOptions(
    image,
    Skia.XYWHRect(0, 0, image.width(), image.height()),
    Skia.XYWHRect(x, y, width, height),
    FilterMode.Linear,
    MipmapMode.Linear,
  );

/** What `draw` draws, gone at `from` and whole by `to`. */
function fading(canvas: SkCanvas, from: SkPoint, to: SkPoint, draw: () => void) {
  const paint = Skia.Paint();
  paint.setBlendMode(BlendMode.DstIn);
  paint.setShader(Skia.Shader.MakeLinearGradient(from, to, [Skia.Color('#00000000'), Skia.Color('#000000')], null, TileMode.Clamp));
  canvas.saveLayer();
  draw();
  canvas.drawPaint(paint);
  canvas.restore();
}

/** The light behind it all. */
function pool(canvas: SkCanvas, x: number, y: number, radius: number, accent: AccentId) {
  const paint = Skia.Paint();
  const { pool: colour } = widgetLooks(accent).dark;
  paint.setDither(true);
  paint.setShader(
    Skia.Shader.MakeRadialGradient({ x, y }, radius, [Skia.Color(`${colour}6B`), Skia.Color(`${colour}00`)], null, TileMode.Clamp),
  );
  canvas.drawCircle(x, y, radius, paint);
}

/** Every lift with its load, as many as there's room for, over the body they train. */
async function drawLifts(canvas: SkCanvas, { lifts, body }: Extract<Note, { of: 'lifts' }>, accent: AccentId, drawn: Drawer) {
  const { height, body: at, small, ...most } = LIFTS;
  pool(canvas, at.x + 0.49 * at.width, 100, 170, accent);
  const picture = await drawn(body);
  const tall = (at.width * picture.height()) / picture.width();
  // An arm gives way to the words, or the last of many would lie on it.
  fading(canvas, { x: small.x - 24, y: 0 }, { x: small.x + 12, y: 0 }, () =>
    place(canvas, picture, { x: at.x, y: at.y - startOf(body) * tall, width: at.width, height: tall }),
  );

  const room = Math.floor((height - 2 * EDGE) / LEAST);
  const named = lifts.length > room ? lifts.slice(0, room - 1) : lifts;
  const more = lifts.length - named.length;
  const rows = named.length + (more > 0 ? 1 : 0);
  const row = Math.min(most.row, (height - 2 * EDGE) / rows);
  // Long names and heavy loads make every line a little smaller, and past that a name is cut short.
  const large = Math.min(most.size, row * 0.56);
  const widest = (key: 'name' | 'load', weight: Weight) => Math.max(...named.map((lift) => line(lift[key], large, weight).getLongestLine()));
  const [names, loads] = [widest('name', '600'), widest('load', '500')];
  const across = small.x - LEFT - GAP;
  const less = Math.max(0.8, Math.min(1, across / (names + loads)));
  const size = less * large;
  const each = Math.ceil(Math.min(less * names, across - less * loads));
  const footOf = (i: number) => (height - row * rows) / 2 + row * (i + 0.5) + HALF * size;
  named.forEach(({ name, load }, i) => {
    write(canvas, line(name, size, '600', WHITE, undefined, each + 1), LEFT, footOf(i));
    write(canvas, line(load, size, '500', SECOND), LEFT + each + GAP, footOf(i));
  });
  if (more > 0) write(canvas, line(`+${more}`, size, '600', SECOND), LEFT, footOf(named.length));
}

/** A twentieth of a day's water at a time, and any at all shows. The widgets' own bottles, which the phone has. */
function bottle(share: number): SkImage {
  const level = share >= 1 ? 100 : Math.max(share > 0 ? 5 : 0, Math.floor(share * 20) * 5);
  const file = new File(Paths.bundle, ios ? 'PlugIns/WellsteadWidgets.appex' : '', `bottle-dark-${level}.webp`);
  const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(file.bytesSync()));
  if (!image) throw new Error(`Could not read ${file.name}`);
  return image;
}

async function drawNumber(canvas: SkCanvas, { number, under, beside }: Extract<Note, { of: 'number' }>, accent: AccentId, drawn: Drawer) {
  pool(canvas, 262, 92, 140, accent);
  write(canvas, line(number, 56, '700', WHITE, -0.045), LEFT, 98);
  write(canvas, line(under, 17, '600', SECOND), LEFT + 2, 125);
  if (beside.of === 'bar') return place(canvas, await drawn(beside), { x: 178, y: 26, width: 168, height: 127 });
  if (beside.of === 'bottle') {
    const image = bottle(beside.share);
    const width = (152 * image.width()) / image.height();
    return place(canvas, image, { x: 262 - width / 2, y: 14, width, height: 152 });
  }
  // Someone lit from their feet up, as far as the day has got.
  const at = { x: 236, y: 8, width: 52, height: 164 };
  place(canvas, await drawn({ of: 'stand', lit: false }), at);
  if (beside.share <= 0) return;
  const lit = await drawn({ of: 'stand', lit: true });
  if (beside.share >= 1) return place(canvas, lit, at);
  const to = at.y + at.height * (1 - beside.share);
  fading(canvas, { x: 0, y: to - 0.05 * at.height }, { x: 0, y: to + 0.04 * at.height }, () => place(canvas, lit, at));
}

/** Gives one of the widgets' pictures, as it is in the dark. */
type Drawer = (shown: Shown) => Promise<SkImage>;

/** What a notification opens to, on black: the phone lays it over whatever's behind, in the dark and in the light. */
export async function drawNote(note: Note, accent: AccentId, drawn: Drawer): Promise<SkImage> {
  const { width, height } = note.of === 'lifts' ? LIFTS : NUMBER;
  const surface = Skia.Surface.Make(width * FINE, height * FINE);
  if (!surface) throw new Error('No room for a picture');
  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color('#000000'));
  canvas.scale(FINE, FINE);
  if (note.of === 'lifts') await drawLifts(canvas, note, accent, drawn);
  else await drawNumber(canvas, note, accent, drawn);
  surface.flush();
  return surface.makeImageSnapshot();
}
