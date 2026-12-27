import { AlphaType, ColorType, Skia } from '@shopify/react-native-skia';

import { systemFont } from '@/lib/system-font';

import type { Ink } from './kit';
import { LABELS } from './shoot';

/** The plates' numbers, white on nothing, in the phone's own type. */
export function printInk(): Ink {
  const [wide, high, across] = [256, 128, 4];
  const [width, height] = [wide * across, high * Math.ceil(LABELS.length / across)];
  const surface = Skia.Surface.Make(width, height)!;
  const font = systemFont(100, '700');
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color('#FFFFFF'));
  LABELS.forEach((label, i) => {
    const box = font.measureText(label);
    const [x, y] = [((i % across) + 0.5) * wide, (Math.floor(i / across) + 0.5) * high];
    surface.getCanvas().drawText(label, x - box.x - box.width / 2, y - box.y - box.height / 2, paint, font);
  });
  surface.flush();
  const info = { width, height, alphaType: AlphaType.Unpremul, colorType: ColorType.RGBA_8888 };
  const sheet = surface.makeImageSnapshot();
  const pixels = sheet.readPixels(0, 0, info) as Uint8Array;
  sheet.dispose();
  surface.dispose();
  return { pixels, width, height, labels: LABELS, across };
}
