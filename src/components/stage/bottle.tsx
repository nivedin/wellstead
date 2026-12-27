import { createPicture, Group, Picture as Drawing, Rect, Shader } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import {
  Easing,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { Layer, make } from '@/components/one/body';
import { drawMoving, inkOf } from '@/components/one/number';
import { Sheet, useBeat } from '@/components/one/scene';
import type { Fit } from '@/lib/one/scenes';
import { FEET, SHOWN, type Dial } from '@/lib/onboarding/plinth';
import { SLOSH, sloshAt, surfaceAt } from '@/lib/stage/bottle';

import { useDial } from './dial';
import { sizeOf, useStageNumber } from './number';
import { useStagePictures } from './pictures';

/** Water up to a line, where its top is seen: as it was on the picture that's half full, laid where it stands now. */
const filled = make(`uniform shader dry;
uniform shader wet;
uniform shader some;
uniform float4 now;
uniform float4 was;
uniform float tilt;
uniform float has;
half4 main(float2 p) {
  half4 c = dry.eval(p);
  float u = (p.x - now.x) / now.z;
  float arc = sqrt(max(0.0, 1.0 - u * u));
  float middle = now.y + tilt * u;
  float near = middle + now.w * arc;
  float far = middle - now.w * arc;
  c = mix(c, wet.eval(p), smoothstep(near - 0.5, near + 0.5, p.y) * has);
  // Its rims lie outside it, as far from it as they were.
  float y = p.y < far ? was.y - was.w * arc - (far - p.y)
    : p.y > near ? was.y + was.w * arc + (p.y - near)
    : was.y + (p.y - middle) / max(now.w, 0.01) * was.w;
  float top = smoothstep(far - 3.0, far - 1.0, p.y) * (1.0 - smoothstep(near + 3.0, near + 10.0, p.y)) * (1.0 - smoothstep(0.985, 1.0, abs(u)));
  return mix(c, some.eval(float2(was.x + u * was.z, y)), top * has);
}`);

export const bottlePictures = ['bottle-empty', 'bottle-half', 'bottle-full'];
const half = surfaceAt(0.5);
const was = [half.x, half.y, half.across, half.down];

/** The part of the stage it's drawn on. */
const TOP = 60;
const FOOT = 740;
/** Where the number's foot is. */
const STANDS = 278;

/** As the plinth is seen everywhere: a little further off than its picture. */
const camera = [
  { translateX: 195 },
  { translateY: SHOWN.feet },
  { scale: SHOWN.k },
  { translateX: -195 },
  { translateY: -FEET },
];

type Props = {
  fit: Fit;
  dark: boolean;
  /** What the number says, and what it's counting to while it does. */
  text: DerivedValue<string>;
  to: DerivedValue<string>;
  /** The longest number it's to be as large as. */
  longest: string;
  turned: SharedValue<number>;
  dial: Dial;
  /** How much of the goal is in it, and how often some's been poured in. */
  level: DerivedValue<number>;
  poured: number;
};

/** The day's water in a bottle on the plinth, how much behind it, and a dial for the next round the plinth's edge. */
export function Bottle({ fit, dark, text, to, longest, turned, dial, level, poured }: Props) {
  const still = useReducedMotion();
  const art = useStagePictures(dark, bottlePictures);
  const beat = useBeat();
  const by = useSharedValue(0);
  const largest = sizeOf(longest);
  const most = useSharedValue(largest);
  useEffect(() => {
    most.set(still ? largest : withTiming(largest, { duration: 260 }));
  }, [largest, still, most]);

  const ink = inkOf(dark);
  const moving = useStageNumber({ text, to, by, most, aside: null, known: true, typing: false, still });
  const number = useDerivedValue(() => {
    beat.get();
    return createPicture((canvas) => drawMoving(canvas, moving, STANDS, '', 1, ink, '#000000'));
  });
  const edge = useDial(turned, dial, 'whole', dark);

  const settling = useSharedValue(1);
  useEffect(() => {
    if (poured === 0 || still) return;
    settling.set(0);
    settling.set(withTiming(1, { duration: SLOSH, easing: Easing.linear }));
  }, [poured, still, settling]);
  const uniforms = useDerivedValue(() => {
    const { x, y, across, down } = surfaceAt(level.get());
    return { now: [x, y, across, down], was, tilt: sloshAt(settling.get()), has: Math.min(1, level.get() / 0.012) };
  });

  const [empty, some, full] = art ?? [];
  return (
    <Sheet fit={fit} top={TOP} foot={FOOT}>
      <Drawing picture={number} />
      {empty && (
        <Group transform={camera}>
          <Rect {...empty.to}>
            <Shader source={filled} uniforms={uniforms}>
              <Layer image={empty.image} on={empty.to} />
              <Layer image={full.image} on={full.to} />
              <Layer image={some.image} on={some.to} />
            </Shader>
          </Rect>
        </Group>
      )}
      <Drawing picture={edge} />
    </Sheet>
  );
}
