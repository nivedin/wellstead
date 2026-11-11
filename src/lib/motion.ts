import { FadeIn, FadeInDown, FadeOut, ReduceMotion } from 'react-native-reanimated';

/**
 * How views come and go. Reduce Motion asks for less movement, not for no fading, so these fade with
 * it on or off. Left to it, Reanimated ends an entering animation in the frame it starts, and on
 * Android the view can stay as it began, unseen: so nothing enters with `FadeIn` itself.
 */
export const fadeIn = (duration: number) => FadeIn.duration(duration).reduceMotion(ReduceMotion.Never);

export const fadeOut = (duration: number) => FadeOut.duration(duration).reduceMotion(ReduceMotion.Never);

/** Fades in coming up `by` into place, or with Reduce Motion (`still`) where it is. */
export const riseIn = (by: number, still: boolean) =>
  FadeInDown.reduceMotion(ReduceMotion.Never).withInitialValues({ transform: [{ translateY: still ? 0 : by }] });
