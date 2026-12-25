import { createPicture, Group, Picture as Drawing } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { accents, type AccentId } from '@/constants/accents';
import { clockFigures } from '@/lib/one/figures';
import type { Figure, Fit, Glow } from '@/lib/one/scenes';

import { Ahead } from './ahead';
import { Body } from './body';
import { drawFigure, drawMoving, inkOf, useMoving } from './number';
import { masks, sideOf, usePictures } from './pictures';
import { Air, Breathing, CLOSER, fadeTo, Sheet, showing, useBeat, usePassing, type Passing } from './scene';

/** How brightly the muscles are lit: as much as they work, more the longer a hold goes on, or coming up at the end. */
export type Lighting = 'set' | 'end' | { startedAt: number | null; goal: number };

type Props = Passing & {
  look: Figure | 'plank';
  fit: Fit;
  dark: boolean;
  accent: AccentId;
  glow: Glow;
  /** The number behind the body, its unit, and which way it last went; or a clock's figures. */
  figures: string;
  word: string;
  by: number;
  known: boolean;
  clock: boolean;
  /** The weight is being changed or typed: kept in its place, with room for the half. */
  roomy: boolean;
  typing: boolean;
  lighting: Lighting;
};

/** Where the number stands behind each figure, and the largest it's drawn: a clock, and any other. */
const stands = {
  front: { foot: 286, most: 196, clock: 150 },
  back: { foot: 286, most: 196, clock: 150 },
  legs: { foot: 290, most: 196, clock: 150 },
  legsback: { foot: 290, most: 196, clock: 150 },
  plank: { foot: 322, most: 200, clock: 162 },
};
const END = { foot: 236, most: 122 };

/** How the body breathes: from where it stands, and by how much. */
const breaths = { set: { foot: 470, by: 0.003 }, end: { foot: 760, by: 0.0016 } };

/** How lit a hold's muscles are before it starts: by day the picture they light up from has no colour of its own. */
const before = (dark: boolean) => (dark ? 0.1 : 0.4);

/** The body on its own, its muscles lit, in front of the number. */
export function FigureScene({
  look,
  fit,
  dark,
  accent,
  glow,
  figures,
  word,
  by,
  known,
  clock,
  roomy,
  typing,
  lighting,
  into,
  out,
}: Props) {
  const pictures = usePictures(sideOf(dark), [`${look}-0`, `${look}-1`]);
  const where = usePictures(masks, look === 'plank' ? [] : [0, 1, 2, 3].map((i) => `${look}-${i}`));
  const light = usePassing({ into, out });
  const ends = lighting === 'end';
  const { foot, most } = ends ? END : stands[look];
  const moving = useMoving({ figures, by, roomy, most, known, typing });

  const ready = pictures != null && where != null;
  const read = useSharedValue(0);
  useEffect(() => {
    if (ready) read.set(fadeTo(1, { wait: 0, ms: into ? 0 : 180 }));
  }, [ready, into, read]);

  const { startedAt, goal } = typeof lighting === 'object' ? lighting : { startedAt: null, goal: 0 };
  const holds = typeof lighting === 'object';
  const least = before(dark);
  const heat = useSharedValue(lighting === 'set' ? 1 : holds ? least : 0);
  const flares = out != null && out.rep > 0;
  useEffect(() => {
    const never = ReduceMotion.Never;
    if (flares) {
      // What's just been logged is felt where it was worked.
      heat.set(
        withSequence(
          withTiming(1.45, { duration: 130, easing: Easing.out(Easing.quad), reduceMotion: never }),
          withTiming(1, { duration: 320, easing: Easing.inOut(Easing.quad), reduceMotion: never }),
        ),
      );
    } else if (ends) {
      // Once the body is there to be seen.
      const there = (into?.into.scene.wait ?? 0) + 420;
      heat.set(withDelay(there, withTiming(1, { duration: 900, easing: Easing.inOut(Easing.cubic), reduceMotion: never }), never));
    } else if (startedAt != null) {
      // Slowly at first, and full at the time to hold for.
      const at = (t: number) => {
        'worklet';
        return least + (1 - least) * t ** 1.6;
      };
      const share = Math.min(1, (Date.now() - startedAt) / 1000 / goal);
      const eased = (t: number) => {
        'worklet';
        return (at(share + (1 - share) * t) - at(share)) / Math.max(1e-6, 1 - at(share));
      };
      const left = (1 - share) * goal * 1000;
      heat.set(
        withSequence(
          withTiming(at(share), { duration: 160, reduceMotion: never }),
          withTiming(1, { duration: left, easing: eased, reduceMotion: never }),
        ),
      );
    } else {
      heat.set(withTiming(holds ? least : 1, { duration: 200, reduceMotion: never }));
    }
  }, [flares, ends, into, holds, startedAt, goal, least, heat]);

  const beat = useBeat();
  const ink = inkOf(dark);
  const mark = accents[accent][dark ? 'dark' : 'light'];
  const size = ends ? 0 : stands[look].clock;
  const number = useDerivedValue(() => {
    beat.get();
    const shown = light.number.get();
    return createPicture((canvas) => {
      if (!clock) {
        drawMoving(canvas, moving, foot, word, shown, ink, mark);
        return;
      }
      ink.paint.setAlphaf(shown * moving.sure.get());
      for (const f of clockFigures(figures, size, ink.widths))
        drawFigure(canvas, f.char, f.x, foot - f.lift, f.size, ink.paint, ink.figures);
    });
  });
  const fade = useAnimatedStyle(() => showing(light.scene.get()));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, fade]}>
      <Air fit={fit} dark={dark} />
      <Sheet fit={fit} foot={440}>
        {!ends && <Ahead dark={dark} />}
        <Drawing picture={number} />
      </Sheet>
      <Breathing fit={fit} {...(ends ? breaths.end : breaths.set)}>
        <Sheet fit={fit} top={200}>
          {pictures && where && (
            <Group transform={CLOSER} opacity={read}>
              <Body pictures={pictures} masks={where} glow={glow} heat={heat} accent={accent} />
            </Group>
          )}
        </Sheet>
      </Breathing>
    </Animated.View>
  );
}
