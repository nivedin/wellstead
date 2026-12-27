import { createPicture, Group, Picture as Drawing, type SkImage } from '@shopify/react-native-skia';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { accents, type AccentId } from '@/constants/accents';
import { extentOf } from '@/lib/one/figures';
import { REP } from '@/lib/one/handover';
import { loaded } from '@/lib/one/iron';
import type { Order } from '@/lib/one/orders';
import { BLEED, type Fit } from '@/lib/one/scenes';
import { numberOf } from '@/lib/one/shots';
import { clearance } from '@/lib/one/skyline';

import { Ahead } from './ahead';
import { Print } from './body';
import { drawMoving, inkOf, useMoving } from './number';
import { type } from './pictures';
import { Air, CLOSER, Sheet, showing, useBeat, usePassing, type Passing } from './scene';
import { movePlates, usePrints, type OnBar, type Prints } from './studio/darkroom';

type Props = Passing & {
  /** The exercise, with its plates as they are now. */
  order: Order;
  fit: Fit;
  accent: AccentId;
  /** The number, its unit, and which way it last went. */
  figures: string;
  word: string;
  by: number;
  known: boolean;
  /** The weight is being changed by steps: closer in on a barbell's plates, with room for the half. */
  changing: boolean;
  typing: 'weight' | 'other' | null;
};

const ease = Easing.bezier(0.23, 1, 0.32, 1);
/** Closer in, by this much, while the weight is changed, about this far down the stage. */
const CLOSE = 0.2;
const HELD_AT = 287;

/** The place to go closer in about, across the stage: the one that brings the near plates in from the side. */
function closeTo(prints: Prints | null, fit: Fit): number {
  const plates = prints?.barbell?.plates;
  if (!plates) return 195;
  const lands = Math.min(272, Math.max(118, plates.x));
  // No further than the picture reaches.
  const [left, right] = [-fit.x / fit.k, 390 + fit.x / fit.k];
  const least = ((1 + CLOSE) * -BLEED - left) / CLOSE;
  const most = ((1 + CLOSE) * (390 + BLEED) - right) / CLOSE;
  return Math.min(most, Math.max(least, ((1 + CLOSE) * plates.x - lands) / CLOSE));
}

type Pair = { was: SkImage | null; now: SkImage | null; plates: SkImage | null };

/** How far down the lifter stands, for the number behind them to be read. */
export function standsDown(prints: Prints, name: string, figures: string, roomy = false, zoom = { by: 1, x: 0, y: 0 }): number {
  const { foot, most } = numberOf(name);
  return clearance(prints.skyline, extentOf(figures, roomy, most, type.widths), foot, zoom);
}

/** The lifter partway into the exercise, drawn on the phone: the number stands between what's near and what's far. */
export function DrawnScene({ order, fit, accent, figures, word, by, known, changing, typing, into, out }: Props) {
  const { dark } = order;
  const still = useReducedMotion();
  const { foot, most } = numberOf(order.exercise.name);
  const light = usePassing({ into, out });
  const roomy = changing || typing === 'weight';
  const moving = useMoving({ figures, by, roomy, most, known, typing: typing !== null });

  // While its new plates slide on, and the whole is drawn anew, the picture that was up stays.
  const prints = usePrints(order);
  const [shown, setShown] = useState(prints);
  const [loads, setLoads] = useState({ order, slides: false });
  if (loads.order.key !== order.key) {
    const { unit } = loads.order;
    setLoads({ order, slides: !still && shown?.barbell != null && unit === order.unit && loads.order.dark === dark });
  } else if (prints && prints !== shown && !loads.slides) {
    setShown(prints);
  }

  // One picture turning into the next, and the plates that are sliding over the first.
  const picture = shown?.still;
  const pair = useSharedValue<Pair>({ was: picture ?? null, now: picture ?? null, plates: null });
  const turned = useSharedValue(1);
  const read = useSharedValue(shown ? 1 : 0);
  const gone = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!picture) return;
    const { was, now, plates } = pair.get();
    if (now === picture) return;
    if (!now) {
      pair.set({ was: picture, now: picture, plates: null });
      read.set(withTiming(1, { duration: 240, easing: ease, reduceMotion: ReduceMotion.Never }));
      return;
    }
    pair.set(turned.get() > 0.5 ? { was: now, now: picture, plates: null } : { was, now: picture, plates });
    turned.set(0);
    turned.set(withTiming(1, { duration: 200, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    // Nothing holds on to the one before once it's gone.
    gone.current = setTimeout(() => pair.set({ was: picture, now: picture, plates: null }), 400);
    return () => clearTimeout(gone.current);
  }, [picture, pair, turned, read]);

  // The plates on the bar, and the change they're in the middle of.
  const bar = useRef<OnBar>({ slides: loaded(order.plates, order.unit), began: 0 });
  const slide = useEffectEvent(() => {
    const { key } = order;
    let begun = false;
    return movePlates({
      order,
      bar: bar.current,
      show: (plates) => {
        clearTimeout(gone.current);
        pair.set({ was: picture ?? null, now: picture ?? null, plates });
        if (!begun) turned.set(0);
        begun = true;
      },
      done: () => setLoads((now) => (now.order.key === key ? { ...now, slides: false } : now)),
    });
  });
  useEffect(() => {
    if (loads.slides) return slide();
    bar.current = { slides: loaded(loads.order.plates, loads.order.unit), began: 0 };
  }, [loads]);

  // The rep that's just been logged; where it isn't drawn, it's felt where it was worked.
  const rep = prints?.rep ?? null;
  const p = useSharedValue(0);
  const heat = useSharedValue(1);
  const logged = out != null && out.rep > 0;
  const play = useEffectEvent(() => {
    if (rep) {
      p.set(
        withSequence(
          withTiming(1, { duration: REP.down, easing: Easing.inOut(Easing.cubic) }),
          withTiming(0, { duration: REP.up, easing: Easing.out(Easing.cubic) }),
        ),
      );
      return;
    }
    heat.set(
      withSequence(
        withTiming(1.45, { duration: 130, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 320, easing: Easing.inOut(Easing.quad) }),
      ),
    );
  });
  useEffect(() => {
    if (logged) play();
  }, [logged]);

  const near = changing && shown?.barbell != null;
  const close = useSharedValue(near ? 1 : 0);
  useEffect(() => {
    close.set(withTiming(near ? 1 : 0, { duration: still ? 0 : near ? 420 : 380, easing: ease }));
  }, [near, still, close]);
  const about = closeTo(shown, fit);
  const down = shown ? standsDown(shown, order.exercise.name, figures, roomy, { by: near ? 1 + CLOSE : 1, x: about, y: HELD_AT }) : 0;
  const low = useSharedValue(down);
  const drawn = shown !== null;
  const stood = useRef(drawn);
  useEffect(() => {
    low.set(withTiming(down, { duration: still || !stood.current ? 0 : 340, easing: ease }));
    stood.current = drawn;
  }, [down, drawn, still, low]);
  const zoom = useDerivedValue(() => [
    { translateX: about },
    { translateY: HELD_AT + low.get() },
    { scale: 1 + CLOSE * close.get() },
    { translateX: -about },
    { translateY: -HELD_AT },
  ]);

  const beat = useBeat();
  const ink = inkOf(dark);
  const mark = accents[accent][dark ? 'dark' : 'light'];
  const number = useDerivedValue(() => {
    beat.get();
    return createPicture((canvas) => drawMoving(canvas, moving, foot, word, light.number.get(), ink, mark));
  });
  const at = useDerivedValue(() => Math.round(Math.min(1, Math.max(0, p.get())) * (rep?.length ?? 0)));
  const was = useDerivedValue(() => (pair.get().was ?? picture) as SkImage);
  const plates = useDerivedValue(() => pair.get().plates);
  const now = useDerivedValue(() => (rep?.[at.get() - 1]?.image ?? pair.get().now ?? picture) as SkImage);
  const fade = useAnimatedStyle(() => showing(light.scene.get()));

  const part = (side: 'near' | 'far') =>
    shown && (
      <Group transform={CLOSER} opacity={read}>
        <Group transform={zoom}>
          <Print
            {...{ was, now, turned, heat, accent }}
            part={shown[side]}
            {...(side === 'near' && shown.barbell && { plates, area: shown.barbell.area })}
          />
        </Group>
      </Group>
    );
  return (
    <Animated.View style={[StyleSheet.absoluteFill, fade]}>
      <Air fit={fit} dark={dark} />
      <Sheet fit={fit}>
        <Ahead dark={dark} rep={rep} />
        {part('far')}
        <Drawing picture={number} />
        {part('near')}
      </Sheet>
    </Animated.View>
  );
}
