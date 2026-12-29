import {
  createPicture,
  Skia,
  TileMode,
  vec,
  type SkFont,
  type SkPicture,
} from '@shopify/react-native-skia';

import { type } from '@/components/one/pictures';
import type { Column, Counter } from '@/lib/onboarding/counter';
import { DRAWN, EYE, wheels, type Turned } from '@/lib/onboarding/pieces';
import type { Run, Show } from '@/lib/onboarding/run';
import { systemFont } from '@/lib/system-font';

/** What the numbers on the pages are written with, drawn a frame at a time on the animation thread. */

const ink = Skia.Paint();
ink.setAntiAlias(true);
ink.setColor(Skia.Color('#FFFFFF'));

/** Written so large a point of its size, a digit's cell is so much over its foot and under it, and letters stand so close. */
const OVER = 0.8555;
const UNDER = 0.1445;
const CLOSE = 0.035;
/** A digit goes as it nears its cell's top or foot, and comes the same way. The cell is a hundred points of its size here. */
const rolling = Skia.Paint();
rolling.setAntiAlias(true);
rolling.setShader(
  Skia.Shader.MakeLinearGradient(
    vec(0, -100 * OVER),
    vec(0, 100 * UNDER),
    ['#FFFFFF00', '#FFFFFF', '#FFFFFF', '#FFFFFF00'].map((color) => Skia.Color(color)),
    [0.01, 0.13, 0.89, 0.99],
    TileMode.Clamp,
  ),
);
/** The room signs have, and how small the tenths are. */
const SIGNS: Record<string, number> = { '.': 0.3, '′': 0.3, '″': 0.42 };
const SMALL = 0.5;
/** The words beside it, their lines, how far off they are, and how light. */
const WORDS = { size: 17, line: 21, apart: 9, light: 0.62 };
/** A digit is drawn this often at most while it flies by, over the way it went in a frame. */
const SMEARS = 3;
const FRAME = 16.7;

/** Where the number stands: its left, its foot, how large it is, and how much larger than drawn the words beside it are. */
export type Stand = { x: number; foot: number; size: number; text: number };

const digitAt = (at: number) => {
  'worklet';
  return ((at % 10) + 10) % 10;
};
/** How wide a place is, a point of its size: between two digits it's between theirs. */
const wideOf = ({ sign, at }: Column) => {
  'worklet';
  if (sign !== null) return SIGNS[sign];
  const on = digitAt(at);
  const digit = Math.floor(on);
  const [a, b] = [type.widths[String(digit)], type.widths[String((digit + 1) % 10)]];
  return a + (b - a) * (on - digit) - CLOSE;
};

/** The number as its digits stand now, and the words beside it. */
export function drawCounter(
  counter: Counter,
  { was, is, t }: Run['beside'],
  { x: left, foot, size, text }: Stand,
  words: SkFont,
): SkPicture {
  'worklet';
  return createPicture((canvas) => {
    let x = left;
    for (const column of counter.columns) {
      const own = size * (column.small ? SMALL : 1);
      const wide = wideOf(column) * own;
      if (column.there > 0.01) {
        canvas.save();
        canvas.translate(x, foot);
        canvas.scale(own / 100, own / 100);
        if (column.sign !== null) {
          ink.setAlphaf(column.there * counter.light);
          canvas.drawText(column.sign, 0, 0, ink, type.figures);
        } else {
          const on = digitAt(column.at);
          const digit = Math.floor(on);
          const went = column.speed * FRAME;
          const times = Math.min(SMEARS, 1 + Math.floor(went / 0.07));
          const each = times > 1 ? 1 - 0.1 ** (1 / times) : 1;
          for (const next of [0, 1]) {
            const char = String((digit + next) % 10);
            const off = next - (on - digit);
            const light = Math.min(1, Math.max(0, 1 - (Math.abs(off) - 0.1) / 0.62)) * column.there * counter.light;
            if (light < 0.01) continue;
            const at = ((wide / own - type.widths[char]) / 2) * 100;
            rolling.setAlphaf(light * each);
            for (let i = 0; i < times; i++)
              canvas.drawText(char, at, (off + (went * i) / times) * 100, rolling, type.figures);
          }
        }
        canvas.restore();
      }
      x += wide * column.room;
    }
    const say = (says: string, light: number) => {
      if (says === '' || light <= 0) return;
      ink.setAlphaf(light * counter.light * WORDS.light);
      const lines = says.split('\n');
      lines.forEach((line, i) =>
        canvas.drawText(line, x + WORDS.apart, foot - (lines.length - 1 - i) * WORDS.line * text, ink, words),
      );
    };
    say(was, 1 - t / 0.4);
    say(is, (t - 0.4) / 0.6);
  });
}
export const wordsFont = (text: number) => systemFont(WORDS.size * text, '500');

const labels = systemFont(17, '600');
const wides = labels.getGlyphWidths(labels.getGlyphIDs('0123456789.′'));
const labelWides = Object.fromEntries([...'0123456789.′'].map((char, i) => [char, wides[i]]));
/** The numbers on a wheel: one every so many marks, how far under the weight's they are, and where the height's end. */
const EVERY = { kg: 10, lb: 10, cm: 10, ft: 12, g: 10 };
const FOOT = 166;
const RIGHT = 177;
const LIGHT = 0.72;

/** The numbers on the wheel of a page, which turn with it. */
export function drawMarks({ place, spot, read, ends }: Show, turned: Turned, width: number): SkPicture {
  'worklet';
  return createPicture((canvas) => {
    if (place !== 'weight' && place !== 'height') return;
    const { r, step } = wheels[place];
    const at = turned[place];
    const every = EVERY[read];
    const eye = (width * EYE) / DRAWN;
    const reach = Math.ceil(1.4 / step / every) * every;
    const { least, most } = ends[place];
    for (let n = Math.ceil((at - reach) / every) * every; n <= at + reach; n += every) {
      if (n < least || n > most) continue;
      const a = (n - at) * step;
      const seen = Math.cos(a);
      const k = (eye / (eye - (seen - 1) * r * spot.k)) * spot.k;
      const tall = place === 'height';
      const light = tall ? (0.52 - Math.abs(a)) / 0.24 : Math.max(0, (seen - 0.2) / 0.7) ** 1.4;
      if (light <= 0.01) continue;
      const text = read === 'kg' ? String(n / 2) : read === 'ft' ? `${n / 12}′` : String(n);
      let wide = 0;
      for (const char of text) wide += labelWides[char];
      ink.setAlphaf(Math.min(1, light) * LIGHT);
      canvas.save();
      if (tall) {
        canvas.translate(spot.x + RIGHT * spot.k, spot.y - Math.sin(a) * r * k);
        canvas.scale(k, k);
        canvas.drawText(text, -wide, 6, ink, labels);
      } else {
        canvas.translate(spot.x + Math.sin(a) * r * k, spot.y + FOOT * spot.k);
        canvas.scale(k * (0.6 + 0.4 * seen), k);
        canvas.drawText(text, -wide / 2, 6, ink, labels);
      }
      canvas.restore();
    }
  });
}

/** How tall what they're drawn on has to be, over a number's foot and under it. */
export const roomFor = (size: number) => ({ over: Math.ceil(OVER * size), under: Math.ceil(UNDER * size) + 4 });
