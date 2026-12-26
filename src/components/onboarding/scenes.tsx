import { createPicture, Group, Picture as Drawing, RadialGradient, Rect, Shader } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import {
  Easing,
  ReduceMotion,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Layer, make, TINT, tintOf } from '@/components/one/body';
import { drawMoving, inkOf, useMoving } from '@/components/one/number';
import type { Picture } from '@/components/one/pictures';
import { Sheet, useBeat } from '@/components/one/scene';
import type { AccentId } from '@/constants/accents';
import { useColors } from '@/constants/theme';
import type { TrainingGoal } from '@/db/enums';
import type { Fit } from '@/lib/one/scenes';
import type { Gear, Years } from '@/lib/onboarding/plan';

import { useArt } from './pictures';

/** A picture in the accent, going out towards its foot. */
const fading = make(`uniform shader plain;
uniform float2 fade;${TINT}
half4 main(float2 p) {
  return tinted(plain.eval(p)) * clamp((fade.y - p.y) / (fade.y - fade.x), 0.0, 1.0);
}`);

/** Two of the same, as lit as \`glow\`. */
const warming = make(`uniform shader plain;
uniform shader lit;
uniform float glow;
uniform float2 fade;${TINT}
half4 main(float2 p) {
  return tinted(mix(plain.eval(p), lit.eval(p), glow)) * clamp((fade.y - p.y) / (fade.y - fade.x), 0.0, 1.0);
}`);

const WHOLE = [9000, 9001];

function Shown({ picture: { image, to }, accent, fade = WHOLE }: { picture: Picture; accent: AccentId; fade?: number[] }) {
  return (
    <Rect {...to}>
      <Shader source={fading} uniforms={{ ...tintOf(accent), fade }}>
        <Layer image={image} on={to} />
      </Shader>
    </Rect>
  );
}

/** Fades, with Reduce Motion too. */
const fadeTo = (value: number, duration: number) => withTiming(value, { duration, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never });
const later = (value: number, wait: number, duration: number) => withDelay(wait, fadeTo(value, duration), ReduceMotion.Never);

/** Lit while it's the one chosen: the next comes up before the last has gone. */
function useChosen(on: boolean, into: number, out: number): SharedValue<number> {
  const light = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    light.set(on ? fadeTo(1, into) : later(0, 110, out));
  }, [on, into, out, light]);
  return light;
}

function Chosen({ on, into, out, ...picture }: { on: boolean; into: number; out: number; picture: Picture; accent: AccentId; fade?: number[] }) {
  const light = useChosen(on, into, out);
  return (
    <Group opacity={light}>
      <Shown {...picture} />
    </Group>
  );
}

export type SceneProps = { fit: Fit; dark: boolean; accent: AccentId };

// ---- The goal

const goals: (TrainingGoal | null)[] = [null, 'muscle', 'strength', 'lean', 'fitness'];
const goalPictures = ['goal-none', 'goal-muscle', 'goal-strength', 'goal-lean', 'goal-fit'];

/** Someone standing at ease, and then as each goal has them. */
export function GoalScene({ fit, dark, accent, goal }: SceneProps & { goal: TrainingGoal | null }) {
  const pictures = useArt(dark, goalPictures);
  return (
    <Sheet fit={fit} top={130} foot={540}>
      {pictures?.map((picture, i) => (
        <Chosen key={goalPictures[i]} on={goals[i] === goal} into={300} out={200} picture={picture} accent={accent} />
      ))}
    </Sheet>
  );
}

// ---- What's in their hands

const plates = ['one-far', 'one-near', 'more-far', 'more-near'];
const handPictures = ['far-0', 'far-1', 'bells-1', 'floor-1', ...plates];

/** How lit they are, by how long they've lifted, and what's on the bar. */
const lights: Record<Years, number> = { new: 0.42, some: 0.72, long: 1 };
const racks: Record<Years, 'one' | 'more' | null> = { new: null, some: 'one', long: 'more' };

/** The picture goes out over the answers. */
const HANDS = [430, 545];
/** How far off a plate starts, along the bar. */
const OFF = { x: 150, y: -17.5 };

/** A bar loaded with the years they've lifted; and once they say what they train with, that instead. */
export function HandsScene({ fit, dark, accent, years, gear, felt }: SceneProps & { years: Years | null; gear: Gear | null; felt: boolean }) {
  const pictures = useArt(dark, handPictures);
  const still = useReducedMotion();
  const bar = gear === null || gear === 'gym';
  const [bars, bells, floor] = [useChosen(bar, 300, 300), useChosen(gear === 'dumbbells', 300, 300), useChosen(gear === 'none', 300, 300)];
  const lit = gear ? 1 : years ? lights[years] : 0;
  const glow = useSharedValue(lit);
  useEffect(() => {
    glow.set(fadeTo(lit, 340));
  }, [lit, glow]);
  const load = (years && racks[years]) ?? (gear === 'gym' ? 'one' : null);

  // The bar gives as the plates come up against it.
  const dip = useSharedValue(0);
  const was = useRef(load);
  useEffect(() => {
    if (was.current === load) return;
    was.current = load;
    if (load === null || still || !felt) return;
    const half = { duration: 150, easing: Easing.inOut(Easing.quad) };
    dip.set(withDelay(390, withSequence(withTiming(4, half), withTiming(0, half))));
    const landed = setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium), 410);
    return () => clearTimeout(landed);
  }, [load, still, felt, dip]);
  const down = useDerivedValue(() => [{ translateY: dip.get() }]);

  const beat = useBeat();
  const tint = tintOf(accent);
  const uniforms = useDerivedValue(() => (beat.get(), { ...tint, glow: glow.get(), fade: HANDS }));
  if (!pictures) return <Sheet fit={fit} top={150} foot={560}>{null}</Sheet>;
  const [plain, warm, two, squat, ...discs] = pictures;
  return (
    <Sheet fit={fit} top={150} foot={560}>
      <Group opacity={bars}>
        <Group transform={down}>
          <Rect {...plain.to}>
            <Shader source={warming} uniforms={uniforms}>
              <Layer image={plain.image} on={plain.to} />
              <Layer image={warm.image} on={warm.to} />
            </Shader>
          </Rect>
          {discs.map((picture, i) => (
            <Plate key={plates[i]} on={load === (i < 2 ? 'one' : 'more')} side={i % 2 === 0 ? -1 : 1} picture={picture} accent={accent} />
          ))}
        </Group>
      </Group>
      <Group opacity={bells}>
        <Shown picture={two} accent={accent} fade={HANDS} />
      </Group>
      <Group opacity={floor}>
        <Floor dark={dark} />
        <Shown picture={squat} accent={accent} />
      </Group>
    </Sheet>
  );
}

/** A plate slides on along the bar from its end, and off again the same way. */
function Plate({ on, side, picture, accent }: { on: boolean; side: 1 | -1; picture: Picture; accent: AccentId }) {
  const still = useReducedMotion();
  const along = useSharedValue(on ? 1 : 0);
  const coming = useSharedValue(on);
  useEffect(() => {
    if (still) {
      along.set(fadeTo(on ? 1 : 0, 240));
      return;
    }
    coming.set(on);
    along.set(
      on
        ? withDelay(110, withTiming(1, { duration: 340, easing: Easing.bezier(0.2, 0.7, 0.2, 1) }))
        : withTiming(0, { duration: 200, easing: Easing.bezier(0.5, 0, 0.8, 0.4) }),
    );
  }, [on, still, along, coming]);
  const place = useDerivedValue(() => {
    const off = still ? 0 : 1 - along.get();
    return [{ translateX: side * OFF.x * off }, { translateY: side * OFF.y * off }];
  });
  const light = useDerivedValue(() => (!still && coming.get() ? Math.min(1, along.get() / 0.4) : along.get()));
  return (
    <Group transform={place} opacity={light}>
      <Shown picture={picture} accent={accent} />
    </Group>
  );
}

/** The light on the floor under someone with nothing in their hands. */
export function Floor({ dark, at = { x: 202, y: 505 } }: { dark: boolean; at?: { x: number; y: number } }) {
  const [rgb, near, far] = dark ? ['255, 240, 244', 0.15, 0.045] : ['40, 40, 62', 0.2, 0.06];
  return (
    <Group transform={[{ translateX: at.x }, { translateY: at.y }, { scaleX: 190 }, { scaleY: 35 }]}>
      <Rect x={-1} y={-1} width={2} height={2}>
        <RadialGradient c={{ x: 0, y: 0 }} r={1} colors={[`rgba(${rgb}, ${near})`, `rgba(${rgb}, ${far})`, `rgba(${rgb}, 0)`]} positions={[0, 0.57, 1]} />
      </Rect>
    </Group>
  );
}

// ---- The week

const weeks = [1, 2, 3, 4, 5, 6, 7].map((n) => `week-${n}`);

/** A bar with a plate for each day of the week they'll train, and how many that is. */
export function WeekScene({ fit, dark, accent, days, by }: SceneProps & { days: number; by: number }) {
  const c = useColors();
  const pictures = useArt(dark, weeks);
  const moving = useMoving({ figures: String(days), by, most: 160 });
  const ink = inkOf(dark);
  const word = days === 1 ? 'day' : 'days';
  const beat = useBeat();
  const number = useDerivedValue(() => {
    beat.get();
    return createPicture((canvas) => drawMoving(canvas, moving, 268, word, 1, ink, c.accent));
  });
  return (
    <Sheet fit={fit} top={130} foot={580}>
      <Drawing picture={number} />
      {pictures?.map((picture, i) => (
        <Chosen key={weeks[i]} on={i + 1 === days} into={220} out={160} picture={picture} accent={accent} />
      ))}
    </Sheet>
  );
}

/** What each scene is drawn from, to have it ahead. */
export const pictures = { goal: goalPictures, hands: handPictures, week: weeks };
