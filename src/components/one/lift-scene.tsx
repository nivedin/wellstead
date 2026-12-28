import { createPicture, Group, Picture as Drawing, type SkImage } from '@shopify/react-native-skia';
import { use, useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { accents, type AccentId } from '@/constants/accents';
import type { Unit } from '@/db/types';
import { Behind } from '@/lib/behind';
import { SHOULDER, loaded, reload, slideTime } from '@/lib/one/iron';
import { REP } from '@/lib/one/handover';
import { lifts, numberDrop, withBar } from '@/lib/one/lifts';
import type { Fit, Lift } from '@/lib/one/scenes';

import { Ahead } from './ahead';
import { Tinted } from './body';
import { drawEnd, endNames, endOf } from './iron';
import { drawMoving, inkOf, useMoving } from './number';
import { sideOf, usePictures } from './pictures';
import { Air, CLOSER, fadeTo, Sheet, showing, useBeat, usePassing, type Passing } from './scene';

type Props = Passing & {
  lift: Lift;
  fit: Fit;
  dark: boolean;
  accent: AccentId;
  /** The number, its unit, and which way it last went. */
  figures: string;
  word: string;
  by: number;
  known: boolean;
  /** The plates on each side, and the unit they're in. */
  plates: number[];
  unit: Unit;
  /** The weight is being changed: closer in, with room for the half. Typed, it has the room from where it was. */
  changing: boolean;
  /** Which number is being typed: another one than the weight takes its place. */
  typing: 'weight' | 'other' | null;
};

const ease = Easing.bezier(0.23, 1, 0.32, 1);
/** Closer in, by this much, while the weight is changed. */
const CLOSE = 0.2;

/** By day, black on white, the lifter stands this far down from a number with a half, which reaches lower. */
export const LOWER = 22;
export const standsLower = (lift: Lift, figures: string, dark: boolean) =>
  lift === 'bench' && !dark && figures.includes('.');

/** The lifter under the bar, from beside it: the number stands behind them, and the plates are the set's own. */
export function LiftScene({
  lift,
  fit,
  dark,
  accent,
  figures,
  word,
  by,
  known,
  plates,
  unit,
  changing,
  typing,
  into,
  out,
}: Props) {
  const still = useReducedMotion();
  const side = sideOf(dark);
  const { frames, foot, most } = lifts[lift];
  const body = usePictures(side, [`${lift}-0`])?.[0];
  const rep = usePictures(side, Array.from({ length: frames + 1 }, (_, i) => `${lift}-${i}`));
  const near = usePictures(side, endNames('near', unit));
  const far = usePictures(side, endNames('far', unit));
  const light = usePassing({ into, out });
  const moving = useMoving({
    figures,
    by,
    roomy: changing || typing === 'weight',
    most,
    known,
    typing: typing !== null,
  });

  // The rep that's just been logged.
  const p = useSharedValue(0);
  const logged = out != null && out.rep > 0;
  useEffect(() => {
    if (!logged) return;
    p.set(
      withSequence(
        withTiming(1, { duration: REP.down, easing: Easing.inOut(Easing.cubic) }),
        withTiming(0, { duration: REP.up, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [logged, p]);

  const close = useSharedValue(changing ? 1 : 0);
  useEffect(() => {
    close.set(withTiming(changing ? 1 : 0, { duration: still ? 0 : changing ? 420 : 380, easing: ease }));
  }, [changing, still, close]);

  const lower = standsLower(lift, figures, dark);
  const low = useSharedValue(lower ? 1 : 0);
  useEffect(() => {
    low.set(withTiming(lower ? 1 : 0, { duration: still ? 0 : 340, easing: ease }));
  }, [lower, still, low]);

  // The plates on the bar, and the change they're in the middle of.
  const iron = useSharedValue(loaded(plates, unit));
  const t = useSharedValue(0);
  const load = `${unit}:${plates.join()}`;
  const last = useRef(load);
  useEffect(() => {
    if (last.current === load) return;
    last.current = load;
    const change = still ? loaded(plates, unit) : reload(iron.get(), t.get(), plates, unit);
    iron.set(change);
    t.set(0);
    const duration = slideTime(change);
    t.set(withTiming(duration, { duration, easing: Easing.linear }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `load` is the plates
  }, [load, still, iron, t]);

  const beat = useBeat();
  // The number is there at once, and the rest as soon as its pictures are read.
  const ready = body != null && near != null;
  const read = useSharedValue(0);
  const behind = use(Behind);
  useEffect(() => {
    if (ready) read.set(fadeTo(1, { wait: 0, ms: into || behind ? 0 : 180 }));
  }, [ready, into, behind, read]);

  const ink = inkOf(dark);
  const mark = accents[accent][dark ? 'dark' : 'light'];
  const number = useDerivedValue(() => {
    beat.get();
    return createPicture((canvas) => {
      drawMoving(canvas, moving, foot + numberDrop(lift, p.get()), word, light.number.get(), ink, mark);
    });
  });
  const shade = dark ? 1 : 0.5;
  const nearEnd = near && endOf(near, unit);
  const farEnd = far && endOf(far, unit);
  const nearIron = useDerivedValue(() =>
    createPicture((canvas) => {
      if (nearEnd) drawEnd(canvas, nearEnd, 1, iron.get(), t.get(), unit, shade, read.get());
    }),
  );
  const farIron = useDerivedValue(() =>
    createPicture((canvas) => {
      if (farEnd) drawEnd(canvas, farEnd, -1, iron.get(), t.get(), unit, 0, read.get());
    }),
  );
  const nearAt = useDerivedValue(() => withBar(lift, SHOULDER, p.get()));
  const farAt = useDerivedValue(() => withBar(lift, -SHOULDER, p.get()));
  const zoom = useDerivedValue(() => [
    { translateY: LOWER * low.get() * (1 - close.get()) },
    { translateY: 287 },
    { scale: 1 + CLOSE * close.get() },
    { translateY: -287 },
  ]);
  const frame = useDerivedValue(() => {
    const at = Math.round(Math.min(1, Math.max(0, p.get())) * frames);
    return ((rep?.[at] ?? body)?.image ?? null) as SkImage;
  });
  const fade = useAnimatedStyle(() => showing(light.scene.get()));

  const farDrawing = (
    <Group transform={CLOSER}>
      <Group transform={zoom}>
        <Group transform={farAt}>
          <Drawing picture={farIron} />
        </Group>
      </Group>
    </Group>
  );
  // White on black, the number goes in front of the far plate, which would eat into it; ink on a light page goes behind.
  const before = dark && lift === 'bench';
  return (
    <Animated.View style={[StyleSheet.absoluteFill, fade]}>
      <Air fit={fit} dark={dark} />
      <Sheet fit={fit}>
        <Ahead dark={dark} rep={rep} />
        {before && farDrawing}
        <Drawing picture={number} />
        {!before && farDrawing}
        <Group transform={CLOSER}>
          <Group transform={zoom}>
            <Group opacity={read}>{body && <Tinted image={frame} on={body.to} accent={accent} />}</Group>
            <Group transform={nearAt}>
              <Drawing picture={nearIron} />
            </Group>
          </Group>
        </Group>
      </Sheet>
    </Animated.View>
  );
}
