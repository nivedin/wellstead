import { createPicture, Picture as Drawing, Skia } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import { Easing, ReduceMotion, useDerivedValue, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { drawPicture } from './iron';
import { useRestPictures, type Picture } from './pictures';

const faint = Skia.Paint();
faint.setAlphaf(1 / 255);
const DOT = { x: 0, y: 0, width: 1, height: 1 };

/**
 * The pictures that come next once a set is logged: `rep`, then the rest's. One is only unpacked when it's first
 * drawn, which takes longer than a frame has to spare: so each is drawn here first, a little apart, as a dot too faint
 * to see.
 */
export function Ahead({ dark, rep }: { dark: boolean; rep?: Picture[] | null }) {
  const rest = useRestPictures(dark);
  const pictures = [...(rep ?? []), ...(rest.pictures ?? []), ...(rest.where ?? []), ...(rest.bar ? [rest.bar] : [])];
  const { length } = pictures;
  const at = useSharedValue(0);
  useEffect(() => {
    at.set(0);
    // Once what's on the screen has settled.
    const each = withTiming(length, { duration: length * 34, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
    at.set(withDelay(500, each, ReduceMotion.Never));
  }, [length, at]);
  const which = useDerivedValue(() => Math.floor(at.get()));
  const dot = useDerivedValue(() => {
    const picture = pictures[which.get()];
    return createPicture((canvas) => {
      if (picture) drawPicture(canvas, { ...picture, to: DOT }, faint);
    });
  });
  return <Drawing picture={dot} />;
}
