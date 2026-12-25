import {
  ClipOp,
  FilterMode,
  MipmapMode,
  Skia,
  TileMode,
  type SkCanvas,
  type SkPaint,
} from '@shopify/react-native-skia';

import type { Unit } from '@/db/types';
import { BESIDE, HELD, hull, ring, spot, type Spot } from '@/lib/one/camera';
import { END, pictured, rackOf, SHOULDER, SLEEVE, slideAt, type Slide } from '@/lib/one/iron';

import type { Picture } from './pictures';

/** One end of the bar: its sleeve, and each plate by its weight. */
export type End = { sleeve: Picture; plates: Record<string, Picture> };

/** One end's pictures, whatever's loaded on it: its sleeve, then the plates there are. */
export const endNames = (end: 'near' | 'far', unit: Unit): string[] => [
  `${end}-sleeve`,
  ...rackOf(unit).map((weight) => `${end}-${unit}-${String(weight).replace('.', '_')}`),
];

export const endOf = ([sleeve, ...plates]: Picture[], unit: Unit): End => ({
  sleeve,
  plates: Object.fromEntries(rackOf(unit).map((weight, i) => [weight, plates[i]])),
});

export function drawPicture(canvas: SkCanvas, { image, from, to }: Picture, paint: SkPaint | null = null) {
  'worklet';
  canvas.drawImageRectOptions(image, from, to, FilterMode.Linear, MipmapMode.None, paint);
}

const paint = Skia.Paint();
const veil = Skia.Paint();
const shadow = Skia.Paint();
shadow.setAntiAlias(true);
// Round a circle of 1: dark under the plate's edge, gone a little past it.
shadow.setShader(
  Skia.Shader.MakeRadialGradient(
    { x: 0, y: 0 },
    1,
    ['rgba(0,0,0,0.62)', 'rgba(0,0,0,0.62)', 'rgba(0,0,0,0.26)', 'rgba(0,0,0,0)'].map((c) => Skia.Color(c)),
    [0, 0.8, 0.89, 1],
    TileMode.Clamp,
  ),
);

/** How far past a plate's edge its shade goes. */
const SHADE = 1.13;

/** Draws the sleeve between two places along the bar, over what's drawn already. */
function drawSleeve(canvas: SkCanvas, sleeve: Picture, from: number, to: number) {
  'worklet';
  // Wider at its end, where the picture's edge is soft.
  const outline = hull([...ring(from, SLEEVE + 0.0006), ...ring(to, SLEEVE + (Math.abs(to) > END ? 0.009 : 0.0006))]);
  const path = Skia.PathBuilder.Make()
    .addPoly(
      outline.map(({ x, y }: Spot) => ({ x, y })),
      true,
    )
    .detach();
  canvas.save();
  canvas.clipPath(path, ClipOp.Intersect, true);
  drawPicture(canvas, sleeve);
  canvas.restore();
}

/** The shade a plate leaves on the one behind it, `at` along the bar. */
function drawShade(canvas: SkCanvas, at: number, r: number, alpha: number) {
  'worklet';
  // The light is above, so it falls a little low.
  const z = HELD[2] - r * 0.05;
  const [o, y, up] = [spot(BESIDE, at, HELD[1], z), spot(BESIDE, at, HELD[1] + 0.01, z), spot(BESIDE, at, HELD[1], z + 0.01)];
  const by = 100 * r * SHADE;
  canvas.save();
  canvas.concat([(y.x - o.x) * by, (up.x - o.x) * by, o.x, (y.y - o.y) * by, (up.y - o.y) * by, o.y, 0, 0, 1]);
  shadow.setAlphaf(alpha);
  canvas.drawCircle(0, 0, 1, shadow);
  canvas.restore();
}

/**
 * Draws one end of the held bar, `t` ms into a change of its plates. `side` is 1 for the near end and −1 for the far
 * one. What's nearer goes over what's behind it: the near end from the shoulder out, the far end from its tip in.
 * `light` is how far it has faded in: a drawing takes no opacity from the group it's in.
 */
export function drawEnd(
  canvas: SkCanvas,
  end: End,
  side: 1 | -1,
  slides: Slide[],
  t: number,
  unit: Unit,
  shade: number,
  light: number,
) {
  'worklet';
  if (light <= 0) return;
  const fading = light < 1;
  if (fading) {
    veil.setAlphaf(light);
    canvas.saveLayer(veil);
  }
  const near = side === 1;
  const tip = END + 0.03;
  drawSleeve(canvas, end.sleeve, side * (SHOULDER - 0.03), side * tip);
  const placed = slides
    .map((s) => ({ s, ...slideAt(s, t) }))
    .sort((a, b) => side * (a.s.at + a.off - b.s.at - b.off));
  for (let i = 0; i < placed.length; i++) {
    const { s, off, alpha } = placed[i];
    const picture = end.plates[String(s.weight)];
    if (!picture || alpha <= 0) continue;
    // The face that's seen: the outer one on this side, the inner one on the far side.
    const inner = SHOULDER + s.at + off;
    const face = near ? inner + s.w : inner;
    const home = pictured(s, unit) - (near ? 0 : s.w);
    const [a, b] = [spot(BESIDE, side * home, HELD[1], HELD[2]), spot(BESIDE, side * face, HELD[1], HELD[2])];
    if (near && i > 0 && off < 0.04) drawShade(canvas, inner, s.r, shade * alpha * (1 - off / 0.04));
    canvas.save();
    canvas.translate(b.x, b.y);
    canvas.scale(b.k / a.k, b.k / a.k);
    canvas.translate(-a.x, -a.y);
    paint.setAlphaf(alpha);
    drawPicture(canvas, picture, paint);
    canvas.restore();
    // The sleeve comes through it towards you.
    if (alpha > 0.5 && (near || face - SHOULDER > 0.002)) drawSleeve(canvas, end.sleeve, side * face, near ? tip : -SHOULDER);
  }
  if (fading) canvas.restore();
}
