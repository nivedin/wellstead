import { createPicture, Group, Image, Picture as Drawing, Rect, Shader } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import { Easing, useDerivedValue, useReducedMotion, useSharedValue, withTiming, type DerivedValue, type SharedValue } from 'react-native-reanimated';

import { Layer, make, TINT } from '@/components/one/body';
import { drawMoving, inkOf } from '@/components/one/number';
import { Sheet, useBeat } from '@/components/one/scene';
import { useDial } from '@/components/stage/dial';
import { useStageNumber } from '@/components/stage/number';
import type { AccentId } from '@/constants/accents';
import { useColors } from '@/constants/theme';
import type { Fit } from '@/lib/one/scenes';
import { headAt, litTo, ROD, SHOWN, tallFor, type Dial, type Says } from '@/lib/onboarding/plinth';
import { tintOf } from '@/lib/one/recolor';

import { useArt } from './pictures';

/** Lit from the feet up as far as `line`, softly, with the light's own edge brighter. */
const rising = make(`uniform shader plain;
uniform shader lit;
uniform shader bright;
uniform float line;
uniform float edge;${TINT}
half4 main(float2 p) {
  float over = line - p.y;
  half4 c = mix(plain.eval(p), lit.eval(p), clamp((9.0 - over) / 21.0, 0.0, 1.0));
  float glows = min(clamp((74.0 + over) / 65.0, 0.0, 1.0), clamp((9.0 - over) / 18.0, 0.0, 1.0));
  return tinted(mix(c, bright.eval(p), glows * edge));
}`);

export const plinthPictures = ['body-0', 'body-1', 'body-2', 'plinth', 'rod'];
/** The part of the stage it's drawn on. */
const TOP = 60;
const FOOT = 740;
/** The number over the rod: how far over it, and how large. */
const OVER = { gap: 5, most: 108 };
/** The camera steps back to take in the whole of someone tall. */
export const BACK = 0.86;
/** How tall they are in the picture, in cm. */
const USUAL = 178;

const moves = { duration: 520, easing: Easing.bezier(0.23, 1, 0.32, 1) };

type Props = {
  fit: Fit;
  dark: boolean;
  accent: AccentId;
  /** What the number behind them says, what it's counting to while it does, and its unit. */
  text: DerivedValue<string>;
  to?: DerivedValue<string>;
  word?: string;
  /** Which way its digits roll at the next change: 1 for more, -1 for less, and 0 to change where they are. */
  by: SharedValue<number>;
  /** It's an answer; until then it's faint. */
  known?: boolean;
  typing?: boolean;
  /** Where the number's foot is, and the largest it's drawn. */
  foot: number;
  most: number;
  /** What's under the mark, and the dial it's on; none while there isn't one. */
  turned: SharedValue<number>;
  dial: Dial | null;
  dialSays: Says;
  /** How far up they're lit, and how bright the light's edge is. */
  level: SharedValue<number>;
  edge: SharedValue<number>;
  /** How tall they are, in cm, with a rod on their head that the number stands on: while it's what's asked. */
  cm: SharedValue<number>;
  measured?: boolean;
};

/** Someone on a round plinth, lit as far as they've got, a number behind their head and a dial round the plinth's edge. */
export function Plinth({ fit, dark, accent, text, to = text, word = '', by, known = true, typing = false, foot, most, turned, dial, dialSays, level, edge, cm, measured = false }: Props) {
  const c = useColors();
  const still = useReducedMotion();
  const art = useArt(dark, plinthPictures);
  const beat = useBeat();
  const tint = tintOf(accent);

  // The camera and the number go where the question wants them.
  const [footNow, mostNow] = [useSharedValue(foot), useSharedValue(most)];
  const up = useSharedValue(measured ? 1 : 0);
  useEffect(() => {
    const timing = still ? { duration: 0 } : moves;
    footNow.set(withTiming(foot, timing));
    mostNow.set(withTiming(most, timing));
    up.set(withTiming(measured ? 1 : 0, timing));
  }, [foot, most, measured, still, footNow, mostNow, up]);
  const edgeOf = useDial(turned, dial, dialSays, dark);
  const back = useDerivedValue(() => 1 + (BACK - 1) * up.get());
  // As tall as anyone, until it's asked.
  const tall = useDerivedValue(() => USUAL + (cm.get() - USUAL) * up.get());

  const ink = inkOf(dark);
  const aside = word.length > 1 ? 9 + ink.words.getTextWidth(word) : 0;
  const mostUp = useDerivedValue(() => mostNow.get() + (OVER.most - mostNow.get()) * up.get());
  const moving = useStageNumber({ text, to, by, most: mostUp, aside, known, typing, still });
  const number = useDerivedValue(() => {
    beat.get();
    const over = headAt(tall.get(), back.get()) - OVER.gap;
    const at = footNow.get() + (over - footNow.get()) * up.get();
    return createPicture((canvas) => drawMoving(canvas, moving, at, word, 1, ink, c.accent));
  });

  const camera = useDerivedValue(() => {
    const k = SHOWN.k * back.get();
    return [{ translateX: 195 }, { translateY: SHOWN.feet }, { scale: k }, { translateX: -195 }, { translateY: -628 }];
  });
  const grown = useDerivedValue(() => {
    const more = tallFor(tall.get()) - 1;
    return [
      { translateX: 195 },
      { translateY: 628 },
      { scaleX: 1 + more * 0.7 },
      { scaleY: 1 + more },
      { translateX: -195 },
      { translateY: -628 },
    ];
  });
  const lit = useDerivedValue(() => ({ ...tint, line: litTo(level.get()) + (level.get() <= 0 ? 40 : level.get() >= 1 ? -60 : 0), edge: edge.get() }));
  const rod = useDerivedValue(() => [{ translateY: headAt(tall.get(), back.get()) - ROD }]);

  const [plain, bright, glow, plinth, bar] = art ?? [];
  return (
    <Sheet fit={fit} top={TOP} foot={FOOT}>
      <Drawing picture={number} />
      {plinth && (
        <Group transform={camera}>
          <Image image={plinth.image} {...plinth.to} fit="fill" />
          <Group transform={grown}>
            <Rect {...plain.to}>
              <Shader source={rising} uniforms={lit}>
                <Layer image={plain.image} on={plain.to} />
                <Layer image={bright.image} on={bright.to} />
                <Layer image={glow.image} on={glow.to} />
              </Shader>
            </Rect>
          </Group>
        </Group>
      )}
      {bar && (
        <Group transform={rod} opacity={up}>
          <Image image={bar.image} {...bar.to} fit="fill" />
        </Group>
      )}
      <Drawing picture={edgeOf} />
    </Sheet>
  );
}
