import { createPicture, Group, Image, Picture as Drawing, Rect, Shader, Skia, type SkCanvas } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import {
  Easing,
  useAnimatedReaction,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { Layer, make, TINT, tintOf } from '@/components/one/body';
import { drawFigure, drawMoving, inkOf, type Moving, type Said } from '@/components/one/number';
import { type } from '@/components/one/pictures';
import { Sheet, useBeat } from '@/components/one/scene';
import type { AccentId } from '@/constants/accents';
import { useColors } from '@/constants/theme';
import { place, seatsOf } from '@/lib/one/figures';
import type { Fit } from '@/lib/one/scenes';
import { dialAt, headAt, litTo, onEdge, ROD, said, SHOWN, tallFor, type Dial, type Says } from '@/lib/onboarding/plinth';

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
/** A number this wide at most, with its word where that's more than a letter. */
const ROOM = 330;
/** The number over the rod: how far over it, and how large. */
const OVER = { gap: 5, most: 108 };
/** The camera steps back to take in the whole of someone tall. */
export const BACK = 0.86;
/** How tall they are in the picture, in cm. */
const USUAL = 178;

const moves = { duration: 520, easing: Easing.bezier(0.23, 1, 0.32, 1) };

const line = Skia.Paint();
line.setAntiAlias(true);
line.setStyle(1);
const fill = Skia.Paint();
fill.setAntiAlias(true);
const mark = Skia.PathBuilder.Make().moveTo(-5.5, -9).lineTo(5.5, -9).lineTo(0, -1.5).close().build();

/** The plinth's edge with `value` under its mark. */
function drawDial(canvas: SkCanvas, value: number, dial: Dial, says: Says, light: number, ink: string) {
  'worklet';
  const colour = Skia.Color(ink);
  const { ticks, numerals } = dialAt(value, dial);
  line.setColor(colour);
  fill.setColor(colour);
  for (const t of ticks) {
    line.setAlphaf(t.light * light);
    line.setStrokeWidth(t.wide);
    canvas.drawLine(t.x0, t.y0, t.x1, t.y1, line);
  }
  for (const n of numerals) {
    const text = said(n.value, says);
    let wide = 0;
    for (const c of text) wide += type.widths[c] * dial.size;
    fill.setAlphaf(n.light * light);
    canvas.save();
    // It leans with the edge, and stands upright.
    canvas.concat([n.lean.x, 0, n.x, n.lean.y, 1, n.y, 0, 0, 1]);
    let x = -wide / 2;
    for (const c of text) {
      drawFigure(canvas, c, x, dial.size * 0.36, dial.size, fill, type.figures);
      x += type.widths[c] * dial.size;
    }
    canvas.restore();
  }
  const at = onEdge(0, 0);
  fill.setAlphaf(light);
  canvas.save();
  canvas.translate(at.x, at.y);
  canvas.drawPath(mark, fill);
  canvas.restore();
}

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
  const shown = useSharedValue(dial ? 1 : 0);
  useEffect(() => {
    const timing = still ? { duration: 0 } : moves;
    footNow.set(withTiming(foot, timing));
    mostNow.set(withTiming(most, timing));
    up.set(withTiming(measured ? 1 : 0, timing));
  }, [foot, most, measured, still, footNow, mostNow, up]);
  // The dial that was there goes with what it said.
  const has = dial !== null;
  const last = useSharedValue<{ dial: Dial; says: Says } | null>(dial && { dial, says: dialSays });
  useEffect(() => {
    if (dial) last.set({ dial, says: dialSays });
    shown.set(withTiming(has ? 1 : 0, { duration: 220 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a dial is one of a few that never change
  }, [has, dialSays, dial?.major, dial?.least, dial?.most, shown, last]);
  const back = useDerivedValue(() => 1 + (BACK - 1) * up.get());
  // As tall as anyone, until it's asked.
  const tall = useDerivedValue(() => USUAL + (cm.get() - USUAL) * up.get());

  const ink = inkOf(dark);
  const inkColour = dark ? '#FFFFFF' : '#131316';
  const aside = word.length > 1 ? 9 + ink.words.getTextWidth(word) : 0;
  const mostUp = useDerivedValue(() => mostNow.get() + (OVER.most - mostNow.get()) * up.get());
  const moving = useNumber({ text, to, by, most: mostUp, aside, known, typing, still });
  const number = useDerivedValue(() => {
    beat.get();
    const over = headAt(tall.get(), back.get()) - OVER.gap;
    const at = footNow.get() + (over - footNow.get()) * up.get();
    return createPicture((canvas) => drawMoving(canvas, moving, at, word, 1, ink, c.accent));
  });
  const edgeOf = useDerivedValue(() =>
    createPicture((canvas) => {
      const on = last.get();
      if (on && shown.get() > 0) drawDial(canvas, turned.get(), on.dial, on.says, shown.get(), inkColour);
    }),
  );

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

type NumberProps = {
  text: DerivedValue<string>;
  to: DerivedValue<string>;
  by: SharedValue<number>;
  most: DerivedValue<number>;
  /** What the unit takes up. */
  aside: number;
  known: boolean;
  typing: boolean;
  still: boolean;
};

/** The number's own movement: its digits roll when it's stepped, and change where they are while it's turned or counts. */
function useNumber({ text, to, by, most, aside, known, typing, still }: NumberProps): Moving {
  const said = useSharedValue<Said>({ was: '', is: '', by: 0 });
  const roll = useSharedValue(1);
  const [size, x, col] = [useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  const sure = useSharedValue(known ? 1 : 0.4);
  const caret = useSharedValue(0);
  const open = useSharedValue(typing ? 1 : 0);

  useAnimatedReaction(
    () => ({ is: text.get(), to: to.get(), most: most.get() }),
    (now) => {
      // What it says and where that goes are set together: a frame apart, its unit would be over its last figure.
      const seats = seatsOf(now.is, now.to);
      // One with a half is drawn a little under its most, which here is all of it.
      const at = place(seats, false, now.most + (seats.indexOf('.') < 0 ? 0 : 6), type.widths, ROOM - aside);
      size.set(at.size);
      x.set(at.x - aside / 2);
      col.set(at.col - aside / 2);
      const { is: was, seats: had } = said.get();
      if (now.is === was && seats === had) return;
      const rolls = now.is === was ? 0 : by.get();
      said.set({ was, is: now.is, by: still ? 0 : rolls, seats });
      if (rolls === 0) {
        roll.set(1);
        return;
      }
      by.set(0);
      roll.set(0);
      roll.set(withTiming(1, { duration: 200, easing: Easing.linear }));
    },
  );
  useEffect(() => {
    sure.set(withTiming(known ? 1 : 0.4, { duration: 200 }));
  }, [known, sure]);
  useEffect(() => {
    open.set(withTiming(typing ? 1 : 0, { duration: still ? 0 : 160 }));
    if (!typing || still) {
      caret.set(typing ? 1 : 0);
      return;
    }
    const lit = (value: number, after: number) => withDelay(after, withTiming(value, { duration: 0 }));
    caret.set(withRepeat(withSequence(lit(1, 0), lit(0, 583), lit(0, 477)), -1));
  }, [typing, still, open, caret]);

  return { said, roll, size, x, col, sure, caret, open };
}
