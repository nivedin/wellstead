import { createPicture, Group, Picture as Drawing, Rect, Shader } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { useDerivedValue, useSharedValue, withTiming, type DerivedValue } from 'react-native-reanimated';

import { Layer, make, TINT } from '@/components/one/body';
import { drawMoving, inkOf } from '@/components/one/number';
import { Sheet, useBeat } from '@/components/one/scene';
import type { AccentId } from '@/constants/accents';
import { tintOf } from '@/lib/one/recolor';
import type { Fit } from '@/lib/one/scenes';

import { sizeOf, useStageNumber } from './number';
import { useStagePictures } from './pictures';

const climbing = make(`uniform shader was;
uniform shader is;
uniform float to;${TINT}
half4 main(float2 p) {
  return tinted(mix(was.eval(p), is.eval(p), to));
}`);

/** Someone as many steps up as the day is tenths done, and there only once all of it is. */
export const stairsPicture = (share: number) =>
  `stairs-${share >= 1 ? 10 : Math.min(9, Math.max(0, Math.round(share * 10)))}`;

/** The part of the stage it's drawn on, and where the number's foot is. */
const TOP = 60;
const FOOT = 640;
const STANDS = 278;
/** A little to the right of its picture, for whoever stands before the first step to have room behind them. */
const asideOf = [{ translateX: 12 }];
/** How long the next step takes. */
const STEP = 420;

type Props = {
  fit: Fit;
  dark: boolean;
  accent: AccentId;
  /** What the number says, and what it's counting to while it does: nothing while there's no telling. */
  text: DerivedValue<string>;
  to: string;
  /** How much of the goal's been walked. */
  share: number;
};

/** Someone on a flight of stairs, as far up it as the day has got, with how many steps that was behind them. */
export function Stairs({ fit, dark, accent, text, to, share }: Props) {
  const beat = useBeat();
  const by = useSharedValue(0);
  const ends = useDerivedValue(() => to);
  const largest = sizeOf(to);
  const most = useDerivedValue(() => largest);
  const ink = inkOf(dark);
  const moving = useStageNumber({ text, to: ends, by, most, aside: null, known: true, typing: false, still: true });
  const number = useDerivedValue(() => {
    beat.get();
    return createPicture((canvas) => drawMoving(canvas, moving, STANDS, '', 1, ink, '#000000'));
  });

  const now = useStagePictures(dark, [stairsPicture(share)])?.[0];
  // The one before stays under the one that comes, till that's there whole.
  const [on, setOn] = useState({ is: now, was: now, taken: 0 });
  if (now && now !== on.is) setOn({ is: now, was: on.is ?? now, taken: on.is ? on.taken + 1 : 0 });
  const { taken } = on;
  const step = useSharedValue(0);
  useEffect(() => {
    step.set(withTiming(taken, { duration: STEP }));
  }, [taken, step]);
  const tint = tintOf(accent);
  const uniforms = useDerivedValue(() => ({ ...tint, to: Math.min(1, Math.max(0, step.get() - taken + 1)) }));

  return (
    <Sheet fit={fit} top={TOP} foot={FOOT}>
      <Drawing picture={number} />
      {on.is && on.was && (
        <Group transform={asideOf}>
          <Rect {...on.is.to}>
            <Shader source={climbing} uniforms={uniforms}>
              <Layer image={on.was.image} on={on.was.to} />
              <Layer image={on.is.image} on={on.is.to} />
            </Shader>
          </Rect>
        </Group>
      )}
    </Sheet>
  );
}
